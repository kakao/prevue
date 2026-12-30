package prevue.server

import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotSame
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.bindings.Watches
import prevue.infrastructure.json.Json
import prevue.server.fake.Fixture

@Timeout(20)
class WatchPoolTest {
    private class Scan(dir: File, private val gate: CountDownLatch? = null) : File(dir.path) {
        val thread = CompletableFuture<Thread>()
        val walks = AtomicInteger()

        override fun isDirectory(): Boolean {
            if (gate == null) thread.complete(Thread.currentThread())
            return super.isDirectory()
        }

        override fun listFiles(): Array<File>? {
            walks.incrementAndGet()
            thread.complete(Thread.currentThread())
            gate?.await()
            return super.listFiles()
        }
    }

    private fun request(port: Int, path: String, body: Map<String, String>? = null): Map<*, *> {
        val connection = URI("http://127.0.0.1:$port$path").toURL().openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 3_000
            connection.readTimeout = 3_000
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(Json.str(body).toByteArray()) }
            }
            return Json.parse(connection.inputStream.bufferedReader().use { it.readText() }) as Map<*, *>
        } finally {
            connection.disconnect()
        }
    }

    @Test fun `소스 탐색이 멈춰도 상태와 독립 렌더가 완료되고 재시작마다 세 감시의 작업 스레드가 정리된다`() {
        Fixture(previews = 1).use { fx ->
            repeat(2) { round ->
                val gate = CountDownLatch(1)
                val source = Scan(fx.libRoot, gate)
                val values = Scan(fx.valuesFile("<resources/>").parentFile)
                val build = Scan(fx.libOut)
                val watches = Watches(true, listOf(source), listOf(values), listOf(build), emptyList(), emptyList(), emptyList())
                val server = PrevueServer(monotonic = SystemClocks.monotonic)
                server.run {
                    val client = ServerBindings.watchClient(watches, closer, SystemClocks.monotonic, SystemClocks.wall)
                    val graph = fx.graph(client = checkNotNull(client), scope = scope)
                    try {
                        serve(graph.entryPoints) { 0 }
                        graph.entryPoints.startWatching()
                        val port = graph.entryPoints.gateway.boundPort
                        source.thread.get(5, TimeUnit.SECONDS)
                        values.thread.get(5, TimeUnit.SECONDS)
                        build.thread.get(5, TimeUnit.SECONDS)
                        assertEquals(true, request(port, "/status")["ok"])
                        assertEquals(true, request(port, "/show", mapOf("target" to fx.file.path))["rendered"])
                        assertTrue(fx.renderer.shown.isNotEmpty())
                        assertEquals(1, source.walks.get())
                        assertTrue(client.sourceStats.isEmpty())
                    } finally {
                        gate.countDown()
                    }
                    if (round == 0) requestRestart("restart", listOf("again")) else requestStop("done")
                }
                for (scan in listOf(source, values, build)) {
                    val worker = scan.thread.get()
                    worker.join(1_000)
                    assertFalse(worker.isAlive)
                }
            }
        }
    }

    @Test fun `감시를 끄면 풀을 등록하지 않는다`() {
        val logs = mutableListOf<String>()
        PrevueServer(monotonic = SystemClocks.monotonic, log = logs::add).run {
            val watches = Watches(false, emptyList(), emptyList(), emptyList(), emptyList(), emptyList(), emptyList())
            assertNull(ServerBindings.watchClient(watches, closer, SystemClocks.monotonic, SystemClocks.wall))
            requestStop("done")
        }
        assertFalse(logs.any { "WatchPool" in it })
    }

    @Test fun `기동 중 실패해도 실행 중인 감시 풀을 닫는다`() {
        val server = PrevueServer(monotonic = SystemClocks.monotonic)
        val worker = CompletableFuture<Thread>()
        assertThrows(IllegalStateException::class.java) {
            server.run {
                val pool = closer.own(WatchPool())
                pool.dispatcher.executor.execute { worker.complete(Thread.currentThread()) }
                assertNotSame(Thread.currentThread(), worker.get(5, TimeUnit.SECONDS))
                error("기동 실패")
            }
        }
        worker.get().join(1_000)
        assertFalse(worker.get().isAlive)
    }
}
