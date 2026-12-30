package prevue.infrastructure.controller.http

import java.net.HttpURLConnection
import java.net.URI
import java.nio.file.Files
import java.util.concurrent.atomic.AtomicInteger
import kotlin.coroutines.EmptyCoroutineContext
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.infrastructure.bindings.SystemClocks
import prevue.server.fake.realDispatchers

class RequestAuthTest {
    private val directory = Files.createTempDirectory("prevue-auth").toFile()
    private val agent = "12".repeat(32)
    private val viewer = "ab".repeat(32)
    private val stops = AtomicInteger()
    private val clock = SystemClocks.monotonic
    private val seat = HttpSeat(0, null, directory, directory, RequestAuth(agent, viewer, clock))
    private val gateway = HttpGateway(clock, seat, emptyList(), EmptyCoroutineContext, realDispatchers) { stops.incrementAndGet() }
    private val port = gateway.run { start(); boundPort }

    @AfterEach fun close() {
        runBlocking { gateway.stop() }
        directory.deleteRecursively()
    }

    private fun connection(path: String, post: Boolean = false): HttpURLConnection =
        (URI("http://127.0.0.1:$port$path").toURL().openConnection() as HttpURLConnection).apply {
            if (post) {
                requestMethod = "POST"
                setRequestProperty("Content-Type", "application/json")
                doOutput = true
            }
        }

    private fun challenge(path: String, key: String): String {
        val nonce = "ef".repeat(32)
        val response = connection(path, path != "/server").apply { setRequestProperty("X-Prevue-Challenge", nonce) }
        val text = response.inputStream.bufferedReader().use { it.readText() }
        val id = text.substringBefore(':')
        assertTrue(Signer(key).matches(text.substringAfter(':'), "hello\n$port\n$nonce\n$id"))
        return id
    }

    private fun post(path: String, key: String, id: String, body: String, actual: String = body): Int {
        val signature = Signer(key).sign("request\n$port\n$id\nPOST\n$path\n", body.toByteArray())
        val response = connection(path, true)
        response.setRequestProperty("X-Prevue-Proof", "$id:$signature")
        response.outputStream.use { it.write(actual.toByteArray()) }
        return response.responseCode.also { response.disconnect() }
    }

    @Test fun missingAndForgedRequestsNeverReachRoutes() {
        val initial = gateway.lastActivityNs
        for (path in listOf("/", "/status", "/identity", "/server", "/events", "/stream", "/viewer/state", "/index.html")) {
            assertEquals(401, connection(path).responseCode, path)
        }
        val id = challenge("/server", agent)
        assertEquals(401, post("/shutdown", viewer, id, "{}"))
        assertEquals(401, post("/shutdown", agent, challenge("/server", agent), "{}", "{ }"))
        assertEquals(0, stops.get())
        assertEquals(initial, gateway.lastActivityNs)
    }

    @Test fun oneUseEvenWhenTwoRequestsRace() {
        val id = challenge("/server", agent)
        val calls = (1..2).map { java.util.concurrent.CompletableFuture.supplyAsync { post("/shutdown", agent, id, "{}") } }
        val codes = calls.map { it.get() }
        assertEquals(listOf(200, 401), codes.sorted())
        assertEquals(1, stops.get())
    }

    @Test fun viewerCanReadRenderedPostureImages() {
        val path = "/viewer/request"
        val name = "AdaptivePearlPreview@original-0.png"
        directory.resolve(name).writeBytes(byteArrayOf(1))
        val body = """{"method":"GET","path":"/$name?t=123"}"""
        assertEquals(200, post(path, viewer, challenge(path, viewer), body))
    }

    @Test fun viewerCannotInvokeAgentOrReadArbitraryFiles() {
        val path = "/viewer/request"
        for (target in listOf("/shutdown", "/status", "/identity", "/index.html", "/../secret.png", "/%2e%2e/secret.json")) {
            val method = if (target == "/shutdown") "POST" else "GET"
            val body = """{"method":"$method","path":"$target","body":{}}"""
            assertEquals(403, post(path, viewer, challenge(path, viewer), body), target)
        }
        assertEquals(0, stops.get())
    }
}
