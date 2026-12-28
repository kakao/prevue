package prevue.infrastructure.controller.http

import prevue.application.lang.MonotonicClock
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.io.File
import java.io.IOException
import java.net.InetSocketAddress
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import prevue.application.lang.runCatchingCancellable
import prevue.application.lang.PrevueDispatchers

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
            runCatchingCancellable { ex.json(code, body) }.onFailure { ex.close() }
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
            try { server.stop(0) } finally { requests.complete() }
        }
    }
    suspend fun awaitStopped() = requests.join()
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
        try {
            dispatch(ex, viewer)
        } catch (e: Throwable) {
            if (e is CancellationException || ex.responseCode != -1) throw e
            val (code, body) = failed(e)
            if (code == 500) e.printStackTrace()
            ex.json(code, body)
        }
    }

    private suspend fun dispatch(ex: HttpExchange, viewer: Boolean) {
        val path = ex.requestURI.path
        val method = ex.requestMethod
        if (viewer) return viewerRequest(ex, path, method)
        if (path == "/server") { ex.sendResponseHeaders(200, -1); ex.close(); return }
        activity.value = monotonic.nowNs()
        if (path == "/shutdown" && method == "POST") {
            val restart = runCatchingCancellable { ex.body()["restart"] == true }.getOrDefault(false)
            ex.json(200, mapOf("ok" to true)); onShutdown.request(restart); return
        }
        if (endpoints.any { it.route(ex, path, method) }) return
        if (method == "GET") static(ex, path) else ex.json(404, mapOf("ok" to false, "error" to "no route $method $path"))
    }

    private suspend fun viewerRequest(ex: HttpExchange, path: String, method: String) {
        if (method !in setOf("GET", "POST") || ex.requestURI.isAbsolute || ex.requestURI.rawAuthority != null) {
            ex.json(403, emptyMap<String, String>())
            return
        }
        activity.value = monotonic.nowNs()
        if (endpoints.any { it.viewer && it.route(ex, path, method) }) return
        if (method == "GET" && path.matches(ARTIFACT)) static(ex, path, staticRoots.take(1))
        else ex.json(403, mapOf("error" to "Viewer operation not allowed"))
    }

    private fun static(ex: HttpExchange, path: String, roots: List<java.nio.file.Path> = staticRoots) {
        val rel = path.trimStart('/').ifEmpty { "index.html" }
        val f = roots.firstNotNullOfOrNull { root -> File(root.toFile(), rel).canonicalFile.takeIf { it.isFile && it.toPath().startsWith(root) } }
        if (f == null) { ex.json(404, mapOf("ok" to false, "error" to "not found: $rel")); return }
        ex.responseHeaders.add("Content-Type", CONTENT_TYPES[f.extension] ?: "application/octet-stream")
        ex.responseHeaders.add("Cache-Control", "no-store")
        val bytes = f.readBytes()
        ex.sendResponseHeaders(200, bytes.size.toLong())
        ex.responseBody.use { it.write(bytes) }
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
