package prevue.server

import prevue.infrastructure.bindings.SystemClocks
import java.io.File
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URI
import java.nio.file.Files
import java.nio.file.attribute.PosixFilePermissions
import prevue.infrastructure.bindings.SessionFiles
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import prevue.application.lang.Clock
import prevue.application.lang.MonotonicClock
import prevue.server.fake.awaitUntil
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import prevue.infrastructure.bindings.EntryHooks
import prevue.server.fake.Fixture
import prevue.infrastructure.json.Json

@Timeout(10)
class PrevueServerTest {
    @Test fun `작업이 끝난 뒤 자원을 역순으로 한 번만 닫는다`() {
        val events = CopyOnWriteArrayList<String>()
        val server = PrevueServer(monotonic = SystemClocks.monotonic, forceExit = { fail("강제 종료 없이 정리해야 한다") })
        server.run {
            closer.own(AutoCloseable { events += "compiler" })
            closer.own(AutoCloseable { events += "renderer" })
            scope.launch(start = CoroutineStart.UNDISPATCHED) {
                try { awaitCancellation() } finally { events += "work" }
            }
            requestStop("first")
            requestStop("second")
        }
        server.close()
        assertEquals(listOf("work", "renderer", "compiler"), events)
        assertFalse(server.scope.isActive)
    }

    @Test fun `다시 띄울 인자는 run 이 돌려주고 그냥 멈추면 null 이다`() {
        val restart = PrevueServer(monotonic = SystemClocks.monotonic, forceExit = { fail("다시 띄우기 정리가 멈췄다") })
        assertEquals(listOf("--show", "A.kt"), restart.run { requestRestart("렌더 스레드를 잃었다", listOf("--show", "A.kt")) })
        assertFalse(restart.scope.isActive)
        assertNull(PrevueServer(monotonic = SystemClocks.monotonic).run { requestStop("stop") })
    }

    @Test fun `자체 복구와 계획한 재시작에서만 전용 파일이 이어진다`() {
        val root = Files.createTempDirectory("prevue-server-auth").toFile()
        try {
            val folder = File(root, "9876-" + "aa".repeat(16)).apply { mkdir() }
            Files.setPosixFilePermissions(folder.toPath(), PosixFilePermissions.fromString("rwx------"))
            for (key in listOf("cli", "viewer", "viewer.html")) {
                val path = File(folder, key).toPath()
                Files.createFile(path, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")))
                Files.writeString(path, if (key == "cli") "ab".repeat(32) else "cd".repeat(32))
            }
            fun start(): PrevueServer {
                val session = SessionFiles(folder, 9876, SystemClocks.monotonic)
                session.publish()
                return PrevueServer(monotonic = SystemClocks.monotonic, finishSession = session::finish)
            }
            start().run { requestRestart("복구", listOf("args")) }
            assertTrue(File(folder, "respawn").isFile)
            assertFalse(File(folder, "restart").exists())
            start().run { requestStop("예정", true) }
            assertFalse(File(folder, "respawn").exists())
            assertTrue(File(folder, "restart").delete())
            assertTrue(File(folder, "viewer.html").isFile)
            start().run { requestStop("종료"); requestStop("늦은 요청", true) }
            assertFalse(folder.exists())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test fun `먼저 온 종료 요청이 이겨 내려가는 서버는 다시 띄우지 않는다`() {
        val server = PrevueServer(monotonic = SystemClocks.monotonic, forceExit = { fail("정리가 멈췄다") })
        assertNull(server.run { requestStop("HTTP /shutdown"); requestRestart("늦게 잃었다", listOf("--show", "A.kt")) })
    }

    @Test fun `포트 충돌도 작업과 이미 만든 자원을 정리한다`() {
        Fixture().use { fx ->
            ServerSocket(0, 16, InetAddress.getByName("127.0.0.1")).use { occupied ->
                val closed = AtomicInteger()
                val server = PrevueServer(monotonic = SystemClocks.monotonic, forceExit = { fail("시작 실패 정리가 멈췄다") })
                assertThrows(java.net.BindException::class.java) {
                    server.run {
                        closer.own(AutoCloseable { closed.incrementAndGet() })
                        serve(fx.graph(scope = scope, hooks = EntryHooks(occupied.localPort, prevue.infrastructure.controller.http.RequestAccess { ex, _ -> ex })).entryPoints) { 0 }
                    }
                }
                assertFalse(server.scope.isActive)
                assertEquals(1, closed.get())
            }
        }
    }

    @Test fun `HTTP 종료는 응답을 보낸 뒤 소유자에게 요청한다`() {
        Fixture().use { fx ->
            val server = PrevueServer(monotonic = SystemClocks.monotonic, forceExit = { fail("HTTP 종료가 멈췄다") })
            val port = CompletableFuture<Int>()
            val done = CompletableFuture<Unit>()
            val closed = AtomicInteger()
            val thread = Thread {
                try {
                    server.run {
                        closer.own(AutoCloseable { closed.incrementAndGet() })
                        val ui = fx.graph(scope = scope, hooks = EntryHooks(0, prevue.infrastructure.controller.http.RequestAccess { ex, _ -> ex }, onShutdown = { requestStop("HTTP") })).entryPoints
                        serve(ui) { 0 }
                        port.complete(ui.gateway.boundPort)
                    }
                    done.complete(Unit)
                } catch (e: Throwable) { port.completeExceptionally(e); done.completeExceptionally(e) }
            }.apply { start() }
            try {
                val c = URI("http://127.0.0.1:${port.get(5, TimeUnit.SECONDS)}/shutdown").toURL().openConnection() as HttpURLConnection
                try {
                    c.requestMethod = "POST"
                    c.setRequestProperty("Content-Type", "application/json")
                    c.connectTimeout = 2_000; c.readTimeout = 2_000
                    assertEquals(200, c.responseCode)
                    assertEquals(mapOf("ok" to true), Json.parse(c.inputStream.bufferedReader().use { it.readText() }))
                } finally { c.disconnect() }
                done.get(5, TimeUnit.SECONDS)
                assertEquals(1, closed.get())
                assertFalse(server.scope.isActive)
            } finally {
                server.requestStop("test cleanup")
                thread.join(5_000)
            }
        }
    }

    @Test fun `동시에 닫아도 정리는 한 번이고 두 호출 모두 완료를 기다린다`() {
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val calls = AtomicInteger()
        val server = PrevueServer(monotonic = SystemClocks.monotonic, forceExit = { fail("중복 종료가 멈췄다") })
        server.closer.own(AutoCloseable { calls.incrementAndGet(); entered.countDown(); release.await() })
        val first = CompletableFuture.runAsync { server.close() }
        assertTrue(entered.await(2, TimeUnit.SECONDS))
        val second = CompletableFuture.runAsync { server.close() }
        try {
            assertFalse(first.isDone)
            assertFalse(second.isDone)
        } finally { release.countDown() }
        first.get(2, TimeUnit.SECONDS); second.get(2, TimeUnit.SECONDS)
        assertEquals(1, calls.get())
    }

    @Test fun `정리가 멈추면 전체 제한 시간에 강제 종료를 요청한다`() {
        val release = CountDownLatch(1)
        val forced = CompletableFuture<Int>()
        val server = PrevueServer(monotonic = SystemClocks.monotonic, shutdownTimeoutMs = 100, forceExit = { forced.complete(it) })
        server.closer.own(AutoCloseable { release.await() })
        val closing = CompletableFuture.runAsync { server.close() }
        try { assertEquals(1, forced.get(2, TimeUnit.SECONDS)) }
        finally { release.countDown() }
        closing.get(2, TimeUnit.SECONDS)
    }

    private fun idleRun(
        idleMs: Long, lastRender: () -> Long, clock: Clock = SystemClocks.wall, monotonic: MonotonicClock = SystemClocks.monotonic,
        during: (port: Int) -> Unit,
    ): String? = Fixture().use { fx ->
        val logs = CopyOnWriteArrayList<String>()
        val finished = CompletableFuture<Boolean>()
        val server = PrevueServer(monotonic = monotonic, idleTimeoutMs = idleMs, idleCheckMs = 20, log = { logs += it },
            finishSession = { restart, respawn -> finished.complete(restart || respawn) }, forceExit = { fail("유휴 종료가 멈췄다") })
        val port = CompletableFuture<Int>()
        val done = CompletableFuture<Unit>()
        val thread = Thread {
            try {
                server.run {
                    val ui = fx.graph(clock = clock, scope = scope, monotonic = monotonic).entryPoints
                    serve(ui, lastRender)
                    port.complete(ui.gateway.boundPort)
                }
                done.complete(Unit)
            } catch (e: Throwable) { port.completeExceptionally(e); done.completeExceptionally(e) }
        }.apply { start() }
        try {
            during(port.get(5, TimeUnit.SECONDS))
            runCatching { done.get(500, TimeUnit.MILLISECONDS) }
            if (done.isDone && !done.isCompletedExceptionally) logs.first { it.startsWith("서버 종료 요청") } else null
        } finally {
            server.requestStop("test cleanup")
            thread.join(5_000)
            assertFalse(finished.get(1, TimeUnit.SECONDS))
        }
    }

    @Test fun `일이 없으면 상한 뒤 스스로 내리고 server 폴링은 활동이 아니다`() {
        val nowNs = AtomicLong(3_000_000_000)
        val idleChecks = AtomicInteger()
        val reason = idleRun(300, {
            idleChecks.incrementAndGet()
            3_000_000_000L
        }, monotonic = nowNs::get) { port ->
            repeat(2) {
                nowNs.addAndGet(100_000_000)
                assertEquals("", URI("http://127.0.0.1:$port/server").toURL().readText())
                val checks = idleChecks.get()
                awaitUntil("폴링 뒤 유휴 검사") { idleChecks.get() >= checks + 2 }
            }
            nowNs.addAndGet(100_000_000)
        }
        assertTrue(reason?.contains("유휴") == true, "유휴로 내려오지 않았다: $reason")
    }

    @Test fun `벽시계가 움직여도 단조 시간이 유휴 상한에 닿아야 내려간다`() {
        val wallMs = AtomicLong(10_000)
        val nowNs = AtomicLong(3_000_000_000)
        val idleChecks = AtomicInteger()
        val reason = idleRun(300, {
            idleChecks.incrementAndGet()
            3_000_000_000L
        }, wallMs::get, nowNs::get) { port ->
            wallMs.addAndGet(10_000)
            val checks = idleChecks.get()
            awaitUntil("벽시계 이동 뒤 유휴 검사") { idleChecks.get() >= checks + 2 }
            assertEquals("", URI("http://127.0.0.1:$port/server").toURL().readText())
            wallMs.addAndGet(-20_000)
            nowNs.addAndGet(300_000_000)
        }
        assertTrue(reason?.contains("유휴") == true, "유휴로 내려오지 않았다: $reason")
    }

    @Test fun `렌더가 이어지는 동안은 내리지 않는다`() {
        val nowNs = AtomicLong(3_000_000_000)
        val idleChecks = AtomicInteger()
        val reason = idleRun(300, {
            idleChecks.incrementAndGet()
            nowNs.get()
        }, monotonic = nowNs::get) {
            repeat(9) {
                nowNs.addAndGet(100_000_000)
                val checks = idleChecks.get()
                awaitUntil("렌더 뒤 유휴 검사") { idleChecks.get() >= checks + 2 }
            }
        }
        assertNull(reason, "렌더가 이어지는데 내려왔다")
    }
}
