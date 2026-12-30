package prevue.server

import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import prevue.common.runCatchingCancellable
import prevue.infrastructure.bindings.EntryPoints
import prevue.infrastructure.bindings.Closer
import prevue.common.PrevueDispatchers
import prevue.common.MonotonicClock

internal class WatchPool : AutoCloseable {
    private val executor = Executors.newFixedThreadPool(2) { Thread(it, "prevue-watcher") }
    val dispatcher = executor.asCoroutineDispatcher()

    override fun close() {
        dispatcher.close()
        executor.awaitTermination(Long.MAX_VALUE, TimeUnit.NANOSECONDS)
    }
}

class PrevueServer(
    private val idleTimeoutMs: Long = 0,
    private val idleCheckMs: Long = 60_000,
    private val shutdownTimeoutMs: Long = 30_000,
    private val log: (String) -> Unit = {},
    private val forceExit: (Int) -> Unit = { Runtime.getRuntime().halt(it) },
    val dispatchers: PrevueDispatchers = realDispatchers,
    private val finishSession: (Boolean, Boolean) -> Unit = { _, _ -> },
    private val monotonic: MonotonicClock,
) : AutoCloseable {
    private enum class Phase { READY, RUNNING, CLOSING }
    private data class Life(val phase: Phase = Phase.READY, val inputs: EntryPoints? = null)
    private class StopRequest(val reason: String, val respawn: List<String>? = null, val failure: Throwable? = null, val restart: Boolean = false)

    private val job = SupervisorJob()
    val scope = CoroutineScope(job + dispatchers.default + CoroutineExceptionHandler { _, e -> log("서버 작업 실패: $e") })
    private val requested = CompletableDeferred<StopRequest>()
    private val life = MutableStateFlow(Life())
    private val closed = CompletableDeferred<Unit>()
    val closer = Closer(log)

    init { require(shutdownTimeoutMs > 0 && idleCheckMs > 0) }

    companion object {
        const val DEFAULT_IDLE_MIN = 60L
        val realDispatchers = PrevueDispatchers(Dispatchers.IO, Dispatchers.Default)
    }

    fun requestStop(reason: String, restart: Boolean = false) { requested.complete(StopRequest(reason, restart = restart)) }

    fun requestFailure(reason: String, failure: Throwable) { requested.complete(StopRequest(reason, failure = failure)) }

    fun requestRestart(reason: String, respawn: List<String>) { requested.complete(StopRequest("다시 띄운다 — $reason", respawn)) }

    fun serve(ui: EntryPoints, lastRenderNs: () -> Long) {
        val before = life.getAndUpdate { if (it.phase == Phase.CLOSING || it.inputs != null) it else it.copy(inputs = ui) }
        check(before.phase != Phase.CLOSING && before.inputs == null) { "서버 입구는 한 번만 시작한다" }
        try { ui.start() } catch (e: IllegalStateException) {
            if (life.value.phase == Phase.CLOSING) return
            throw e
        }
        if (idleTimeoutMs > 0) scope.launch(CoroutineName("prevue-idle")) { stopWhenIdle(ui, lastRenderNs) }
    }

    private suspend fun stopWhenIdle(ui: EntryPoints, lastRenderNs: () -> Long) {
        while (true) {
            delay(idleCheckMs)
            val nowNs = monotonic.nowNs()
            val idle = minOf(nowNs - ui.lastActivityNs, nowNs - lastRenderNs()) / 1_000_000
            if (idle >= idleTimeoutMs) return requestStop("${idle / 60_000}분 유휴 — 다시 쓰려면 show 도구로 프리뷰를 연다")
        }
    }

    fun run(assemble: PrevueServer.() -> Unit): List<String>? {
        val before = life.getAndUpdate { if (it.phase == Phase.READY) it.copy(phase = Phase.RUNNING) else it }
        check(before.phase == Phase.READY) { "서버는 한 번만 실행한다" }
        val hook = Thread({ requestStop("JVM 종료"); close() }, "prevue-shutdown")
        Runtime.getRuntime().addShutdownHook(hook)
        try {
            assemble()
            val stop = runBlocking { requested.await().also { life.value.inputs?.flushRestart() } }
            log("서버 종료 요청: ${stop.reason}")
            stop.failure?.let { throw it }
            return stop.respawn
        } finally {
            try { close() } finally {
                // 외부: JVM 종료가 시작된 뒤의 removeShutdownHook 은 IllegalStateException 을 던진다
                runCatchingCancellable { Runtime.getRuntime().removeShutdownHook(hook) }
                    .onFailure { if (it !is IllegalStateException) System.err.println("[prevue] 종료 hook 을 못 지웠다: $it") }
            }
        }
    }

    override fun close() {
        requestStop("close")
        val before = life.getAndUpdate { it.copy(phase = Phase.CLOSING) }
        if (before.phase == Phase.CLOSING) {
            runBlocking { closed.await() }
            return
        }
        startWatchdog()
        try {
            val ui = before.inputs
            clean("입구") { ui?.stopInputs() }
            scope.cancel()
            clean("서버 작업·프레임·HTTP") { runBlocking { job.join(); ui?.awaitStopped() } }
            clean("자원과 인증") { runBlocking {
                try { closer.close() } finally {
                    requested.await().let { finishSession(it.restart, it.respawn != null) }
                }
            } }
        } finally {
            closed.complete(Unit)
        }
    }

    private fun startWatchdog() {
        Thread({
            val done = runBlocking { withTimeoutOrNull(shutdownTimeoutMs) { closed.await() } }
            if (done == null) {
                log("${shutdownTimeoutMs}ms 안에 정리되지 않았다 — 강제 종료")
                forceExit(1)
            }
        }, "prevue-shutdown-watchdog").apply { isDaemon = true; start() }
    }

    private fun clean(name: String, action: () -> Unit) {
        try { action() } catch (e: Exception) { log("$name 정리 실패: $e") }
    }
}
