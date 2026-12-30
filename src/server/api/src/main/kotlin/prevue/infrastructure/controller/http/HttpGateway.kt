package prevue.infrastructure.controller.http

import prevue.common.MonotonicClock
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.io.File
import java.io.IOException
import java.net.InetSocketAddress
import java.net.URI
import java.nio.file.Path
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import prevue.common.runCatchingCancellable
import prevue.common.PrevueDispatchers

internal class HttpGateway(
    private val monotonic: MonotonicClock,
    private val seat: HttpSeat,
    private val endpoints: List<HttpEndpoint>,
    requestContext: CoroutineContext,
    dispatchers: PrevueDispatchers,
    private val onShutdown: HttpShutdown,
) {
    private val server = HttpServer.create()
    private val requests = SupervisorJob(requestContext[Job])
    private val scope = CoroutineScope(requestContext + requests + dispatchers.io.limitedParallelism(64, "prevue-http") + CoroutineName("prevue-http"))
    private val streams = SupervisorJob(requestContext[Job])
    private val streamScope = CoroutineScope(requestContext + streams + dispatchers.io + CoroutineName("prevue-http-stream"))
    private val stopped = MutableStateFlow(false)
    private val staticRoots = listOf(seat.outDir, seat.viewerDir).map { it.canonicalFile.toPath() }

    init {
        server.createContext("/") { ex ->
            if (stopped.value) ex.close()
            else scope.launch { handle(ex) }.invokeOnCompletion { if (it != null) ex.close() }
        }
    }

    private suspend fun handle(ex: HttpExchange) {
        try {
            route(ex)
        } catch (e: Throwable) {
            if (e is CancellationException) throw e
            if (stopped.value) { ex.close(); return }
            val (code, body) = failed(e)
            if (e is IOException) System.err.println("[prevue] 응답을 못 보냈다 ${ex.requestMethod} ${ex.requestURI.path}: $e")
            else if (code == 500) e.printStackTrace()
            if (ex.responseCode != -1) ex.close()
            else runCatchingCancellable { ex.json(code, body) }.onFailure { ex.close() }
        }
    }

    val boundPort: Int get() = server.address.port
    fun start() {
        check(!stopped.value)
        server.bind(InetSocketAddress("127.0.0.1", seat.port), 16)
        server.start()
    }
    fun stopAccepting() {
        if (stopped.compareAndSet(expect = false, update = true)) {
            try { server.stop(0) } finally {
                requests.complete()
                streams.cancel()
            }
        }
    }
    suspend fun awaitStopped() { requests.join(); streams.join() }
    suspend fun stop() { stopAccepting(); awaitStopped() }

    private val activity = MutableStateFlow(monotonic.nowNs())
    val lastActivityNs: Long get() = activity.value

    private suspend fun route(source: HttpExchange) {
        RequestGuard.refusal(source, boundPort)?.let { source.json(it.status, mapOf("ok" to false, "error" to it.error)); return }
        val viewer = source.requestURI.toString() == RequestAuth.VIEWER
        if (viewer && source.requestHeaders.getFirst("Origin") == "null") {
            source.responseHeaders.add("Access-Control-Allow-Origin", "null")
            source.responseHeaders.add("Access-Control-Expose-Headers", "X-Prevue-Reply")
            if (source.requestMethod == "OPTIONS") {
                source.responseHeaders.add("Access-Control-Allow-Methods", "POST")
                source.responseHeaders.add("Access-Control-Allow-Headers", "Content-Type, X-Prevue-Challenge, X-Prevue-Proof")
                source.sendResponseHeaders(204, -1)
                source.close()
                return
            }
        }
        if (viewer && source.requestMethod != "POST") { source.close(); return }
        val ex = seat.access.authenticate(source, boundPort) ?: return
        if (!viewer && ex.requestURI.path == "/shutdown" && ex.requestMethod == "POST") shutDown(ex)
        else send(ex, answer(ex, viewer))
    }

    private fun shutDown(ex: HttpExchange) {
        activity.value = monotonic.nowNs()
        val restart = runCatchingCancellable { request(ex, viewer = false).body()["restart"] == true }.getOrDefault(false)
        ex.json(200, mapOf("ok" to true))
        onShutdown.request(restart)
    }

    private fun request(ex: HttpExchange, viewer: Boolean): HttpRequest {
        val target = ex.requestURI
        return HttpRequest(ex.requestMethod, target.path, target.rawQuery, viewer) { ex.requestBody.readBytes() }
    }

    private suspend fun answer(ex: HttpExchange, viewer: Boolean): HttpReply = try {
        val reply = dispatch(ex.requestURI, request(ex, viewer))
        if (reply is HttpReply.Json) reply.encoded() else reply
    } catch (e: Throwable) {
        if (e is CancellationException) throw e
        val (code, body) = failed(e)
        if (code == 500) e.printStackTrace()
        HttpReply.Json(code, body)
    }

    private fun send(ex: HttpExchange, reply: HttpReply) = when (reply) {
        is HttpReply.Json -> ex.write(reply.encoded())
        is HttpReply.Bytes -> ex.write(reply)
        is HttpReply.Empty -> { ex.sendResponseHeaders(reply.code, -1); ex.close() }
        is HttpReply.Stream -> stream(ex, reply)
    }

    private fun stream(ex: HttpExchange, reply: HttpReply.Stream) {
        ex.responseHeaders.add("Content-Type", reply.type)
        ex.responseHeaders.add("Cache-Control", "no-store")
        ex.sendResponseHeaders(200, 0)
        val output = ex.responseBody
        streamScope.launch(start = CoroutineStart.ATOMIC) {
            try {
                reply.writes.collect { pieces ->
                    for (piece in pieces) output.write(piece)
                    output.flush()
                }
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                if (e !is IOException) System.err.println("[prevue] 스트림을 보내지 못했다: $e")
            } finally {
                runCatchingCancellable { output.close() }.onFailure { if (it !is IOException) System.err.println("[prevue] 스트림을 닫지 못했다: $it") }
            }
        }
    }

    private suspend fun dispatch(target: URI, request: HttpRequest): HttpReply {
        if (request.viewer) return viewerReply(target, request)
        if (request.path == "/server") return HttpReply.Empty(200)
        activity.value = monotonic.nowNs()
        return endpoints.firstNotNullOfOrNull { it.route(request) }
            ?: if (request.method == "GET") static(request.path)
            else HttpReply.Json(404, mapOf("ok" to false, "error" to "no route ${request.method} ${request.path}"))
    }

    private suspend fun viewerReply(target: URI, request: HttpRequest): HttpReply {
        if (request.method !in setOf("GET", "POST") || target.isAbsolute || target.rawAuthority != null)
            return HttpReply.Json(403, emptyMap<String, String>())
        activity.value = monotonic.nowNs()
        return endpoints.firstNotNullOfOrNull { endpoint -> if (endpoint.viewer) endpoint.route(request) else null }
            ?: if (request.method == "GET" && request.path.matches(ARTIFACT)) static(request.path, staticRoots.take(1))
            else HttpReply.Json(403, mapOf("error" to "Viewer operation not allowed"))
    }

    private fun static(path: String, roots: List<Path> = staticRoots): HttpReply {
        val relative = path.trimStart('/').ifEmpty { "index.html" }
        val file = roots.firstNotNullOfOrNull { root -> File(root.toFile(), relative).canonicalFile.takeIf { it.isFile && it.toPath().startsWith(root) } }
            ?: return HttpReply.Json(404, mapOf("ok" to false, "error" to "not found: $relative"))
        return HttpReply.Bytes(200, CONTENT_TYPES[file.extension] ?: "application/octet-stream", "no-store", file.readBytes())
    }
}

private val CONTENT_TYPES = mapOf(
    "html" to "text/html; charset=utf-8", "png" to "image/png", "json" to "application/json",
    "js" to "text/javascript", "css" to "text/css", "svg" to "image/svg+xml", "woff2" to "font/woff2",
)

internal fun interface HttpShutdown {
    fun request(restart: Boolean)
}

private val ARTIFACT = Regex("""/[\p{L}\p{N}_@. -]+[.](png|json)""")
