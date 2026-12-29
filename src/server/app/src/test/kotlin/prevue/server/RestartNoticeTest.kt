package prevue.server

import java.io.IOException
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.Socket
import java.net.URI
import java.nio.charset.StandardCharsets.UTF_8
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import prevue.application.domain.model.Verbatim
import prevue.application.lang.PrevueDispatchers
import prevue.infrastructure.bindings.EntryHooks
import prevue.infrastructure.bindings.EntryPoints
import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.controller.browser.UiEvent
import prevue.infrastructure.controller.http.RequestAccess
import prevue.server.fake.Fixture
import prevue.server.fake.awaitUntil
import prevue.server.fake.realDispatchers

@Timeout(20)
class RestartNoticeTest {
    @Test fun `다시 시작을 요청받은 서버는 늦게 쓰이는 알림까지 보낸 뒤 연결을 끊는다`() = served { running ->
        val viewers = List(3) { Viewer(running.port) }
        viewers.forEach(Viewer::awaitState)
        running.io.late.set(true)
        val connection = URI("http://127.0.0.1:${running.port}/shutdown").toURL().openConnection() as HttpURLConnection
        connection.requestMethod = "POST"
        connection.setRequestProperty("Content-Type", "application/json")
        connection.doOutput = true
        connection.outputStream.use { it.write("""{"restart":true}""".toByteArray(UTF_8)) }
        assertEquals(200, connection.responseCode)
        viewers.forEach { assertTrue(it.restarted(), "다시 시작 알림을 받지 못하고 끊겼다") }
        running.awaitClosed()
    }

    @Test fun `알림 뒤 내려가기 전에 붙은 뷰어도 다시 시작 알림을 받는다`() = served { running ->
        running.ui.announceRestart()
        val viewer = Viewer(running.port)
        viewer.awaitState()
        running.server.requestStop("다시 시작", restart = true)
        assertTrue(viewer.restarted(), "늦게 붙은 뷰어가 다시 시작 알림을 받지 못했다")
        running.awaitClosed()
    }

    @Test fun `읽지 않는 뷰어는 1초만 기다리고 다른 뷰어는 알림을 받는다`() = served { running ->
        stuckViewer(running).use {
            val live = Viewer(running.port)
            live.awaitState()
            jam(running)
            running.ui.announceRestart()
            val startedNs = System.nanoTime()
            running.server.requestStop("다시 시작", restart = true)
            assertTrue(live.restarted(), "멈춘 뷰어 때문에 다른 뷰어가 알림을 받지 못했다")
            running.awaitClosed()
            val tookMs = (System.nanoTime() - startedNs) / 1_000_000
            assertTrue(tookMs in 900..5_000, "멈춘 뷰어를 기다린 시간이 ${tookMs}ms 다")
        }
    }

    @Test fun `다시 시작이 아니면 뷰어를 기다리지도 끊지도 않고 지나간다`() = served { running ->
        stuckViewer(running).use {
            jam(running)
            runBlocking { running.ui.flushRestart() }
            assertEquals(1, running.ui.feed.viewerCount)
        }
    }

    private class Served(val port: Int, val ui: EntryPoints, val server: PrevueServer, val io: LateDispatcher, private val done: CompletableFuture<Unit>) {
        fun awaitClosed() { done.get(10, TimeUnit.SECONDS) }
    }

    private fun served(use: (Served) -> Unit) = Fixture(previews = 1).use { fx ->
        val io = LateDispatcher()
        val dispatchers = PrevueDispatchers(io, realDispatchers.default)
        val server = PrevueServer(monotonic = SystemClocks.monotonic, forceExit = { fail("다시 시작 정리가 멈췄다") })
        val ready = CompletableFuture<EntryPoints>()
        val done = CompletableFuture<Unit>()
        val thread = Thread {
            try {
                server.run {
                    val hooks = EntryHooks(0, RequestAccess { ex, _ -> ex }, onRestart = { requestStop("HTTP", restart = true) })
                    val ui = fx.graph(scope = scope, hooks = hooks, dispatchers = dispatchers).entryPoints
                    serve(ui) { 0 }
                    ready.complete(ui)
                }
                done.complete(Unit)
            } catch (e: Throwable) { ready.completeExceptionally(e); done.completeExceptionally(e) }
        }.apply { start() }
        try {
            val ui = ready.get(5, TimeUnit.SECONDS)
            use(Served(ui.gateway.boundPort, ui, server, io, done))
        } finally {
            server.requestStop("test cleanup")
            thread.join(10_000)
        }
    }

    private fun stuckViewer(running: Served): Socket {
        val socket = Socket(InetAddress.getByName("127.0.0.1"), running.port)
        socket.getOutputStream().write("GET /events HTTP/1.1\r\nHost: 127.0.0.1:${running.port}\r\n\r\n".toByteArray(UTF_8))
        awaitUntil("읽지 않는 뷰어가 붙기") { running.ui.feed.viewerCount == 1 }
        return socket
    }

    private fun jam(running: Served) {
        val big = Verbatim("x".repeat(500_000))
        repeat(40) { running.ui.feed.pushUi(UiEvent.Flash(big)) }
    }

    private class LateDispatcher : CoroutineDispatcher() {
        val late = AtomicBoolean(false)
        private val delayed = CompletableFuture.delayedExecutor(100, TimeUnit.MILLISECONDS, realDispatchers.io.asExecutor())
        override fun dispatch(context: CoroutineContext, block: Runnable) {
            if (late.get()) delayed.execute(block)
            else realDispatchers.io.dispatch(context, block)
        }
    }

    private class Viewer(port: Int) {
        private val state = CompletableFuture<Unit>()
        private val restarted = CompletableFuture<Boolean>()

        init {
            Thread {
                var seen = false
                try {
                    val connection = URI("http://127.0.0.1:$port/events").toURL().openConnection() as HttpURLConnection
                    connection.inputStream.bufferedReader(UTF_8).forEachLine {
                        if ("\"type\":\"state\"" in it) state.complete(Unit)
                        if ("\"kind\":\"restart\"" in it) seen = true
                    }
                } catch (_: IOException) { }
                restarted.complete(seen)
            }.apply { isDaemon = true; start() }
        }

        fun awaitState() { state.get(5, TimeUnit.SECONDS) }
        fun restarted(): Boolean = restarted.get(10, TimeUnit.SECONDS)
    }
}
