package prevue.application.service

import prevue.domain.model.TextEntry
import prevue.domain.model.InputDelivery
import prevue.application.port.LiveLook
import prevue.domain.model.Cover
import prevue.domain.model.Popup
import prevue.domain.model.ViewNode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.withContext
import prevue.domain.model.Bitmap
import prevue.domain.model.PreviewSpec
import prevue.common.runCatchingCancellable
import prevue.domain.model.Frame
import prevue.application.port.LiveSession
import prevue.application.port.LiveSessionFactory
import prevue.application.port.PendingRender
import prevue.domain.model.LiveFrame
import prevue.domain.model.FrameReport
import prevue.domain.policy.Pacing

internal class LiveLoop(private val sessions: LiveSessionFactory, private val now: () -> Long, private val log: (String) -> Unit) {
    private var session: LiveSession? = null
    private var pacing: Pacing? = null
    private var nextAt: Long? = null
    private var inputSeq = 0L
    private var frameSeq = 0L
    private var screenSeq = 0L
    private var lastImage: Bitmap? = null
    private var lastShot: SettledShot? = null
    private var lastShotSemantics = false
    private var dirty = false
    private val waiters = ArrayList<Waiter>()

    private class Waiter(val seq: Long, val semantics: Boolean, val deadline: Long, val reply: CompletableDeferred<SettledShot>)

    private val _screen = MutableStateFlow<LiveFrame?>(null)
    val screen: StateFlow<LiveFrame?> = _screen
    private val _shots = MutableSharedFlow<SettledShot>(extraBufferCapacity = 16, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    val shots: SharedFlow<SettledShot> = _shots
    private val _watching = MutableStateFlow(false)
    val watching: StateFlow<Boolean> = _watching

    interface Rider {
        suspend fun frame(session: LiveSession)
        suspend fun stop(session: LiveSession, catchUp: suspend () -> Unit): Boolean
    }

    private val _report = MutableStateFlow(FrameReport(emptyMap(), emptyList()))
    val report: StateFlow<FrameReport> = _report
    private val _latest = MutableStateFlow<SettledShot?>(null)
    val unrecorded: SettledShot? get() = _latest.value?.takeUnless { it.claimed }
    fun take(shot: SettledShot): Boolean = _latest.compareAndSet(shot, null)
    private val _lastInputAt = MutableStateFlow<Long?>(null)
    val lastInputAt: StateFlow<Long?> = _lastInputAt

    val preview: PreviewSpec? get() = session?.preview
    val changed: Boolean get() = session != null && dirty
    val lastInput: Long get() = inputSeq

    suspend fun open(wanted: PreviewSpec, interactive: Boolean, ownLoader: Boolean = false): PendingRender {
        close()
        val opened = sessions.open(wanted, interactive, ownLoader)
        if (!opened.opened.out.ok) { closeQuietly(opened); return opened.opened }
        session = opened
        dirty = false
        lastShot = null
        wake("open")
        return opened.opened
    }

    suspend fun ensure(wanted: PreviewSpec, interactive: Boolean): PendingRender? = if (session?.preview == wanted) null else open(wanted, interactive)

    suspend fun close() {
        val held = session ?: return
        session = null
        _latest.value = null
        _screen.value = null
        rest()
        fail(IllegalStateException(CLOSED))
        closeQuietly(held)
    }

    private suspend fun closeQuietly(closing: LiveSession) = withContext(NonCancellable) {
        runCatchingCancellable { closing.close() }.onFailure { log("세션을 닫지 못했다: $it") }
    }

    suspend fun renderAt(wanted: PreviewSpec, ms: Long): PendingRender {
        close()
        val opened = sessions.open(wanted, interactive = false, ownLoader = true)
        try {
            return if (opened.opened.out.ok) opened.renderAt(ms) else opened.opened
        } finally {
            closeQuietly(opened)
        }
    }

    suspend fun look(semantics: Boolean): LiveLook {
        _latest.value = null
        return render(semantics)
    }

    private suspend fun render(semantics: Boolean): LiveLook = current().look(semantics).also { dirty = false }

    fun cover(target: ViewNode, x: Int, y: Int): Cover = current().cover(target, x, y)

    fun popupAt(x: Int, y: Int): Popup? = current().popupAt(x, y)

    suspend fun touch(type: String, x: Int, y: Int): Long {
        current().touch(type, x, y)
        return input("touch:$type", when (type.lowercase()) { "press" -> true; "drag" -> null; else -> false })
    }

    fun type(text: String): Pair<Long, TextEntry> {
        val entry = current().type(text)
        return input("type") to entry
    }

    fun wheel(x: Int, y: Int, dx: Float, dy: Float): Pair<Long, Boolean> {
        val live = current()
        val seq = input("wheel")
        return seq to live.scroll(x, y, dx, dy)
    }

    data class WheelResult(val seq: Long, val ok: Boolean, val delivery: InputDelivery)

    suspend fun seek(x: Int, y: Int, dx: Float, dy: Float, pieces: Int, rider: Rider): WheelResult {
        val live = current()
        val seq = input("wheel")
        val sample = suspend { rider.frame(live) }
        for (i in 0 until pieces) {
            if (!live.scroll(x, y, dx / pieces, dy / pieces)) {
                return WheelResult(seq, false, if (i == 0) InputDelivery.UNKNOWN else InputDelivery.SENT)
            }
            // 외부: Compose의 휠 스크롤은 프레임 시계로 이어 가는 애니메이션이라 조각 사이에 프레임이 돌아야 움직인다
            frame(now(), SEEK_FRAME_MS) ?: return WheelResult(seq, false, InputDelivery.SENT)
            sample()
            if (rider.stop(live) { catchUp(sample) }) break
        }
        val ended = live.scroll(x, y, 0f, 0f)
        catchUp(sample)
        return WheelResult(seq, ended, InputDelivery.SENT)
    }

    private suspend fun catchUp(each: suspend () -> Unit) {
        var still = 0
        repeat(CATCH_UP_FRAMES) {
            if (still >= 2) return
            val drawn = frame(now(), SEEK_FRAME_MS) ?: return
            each()
            still = if (drawn.changed) 0 else still + 1
        }
    }

    fun resize(next: PreviewSpec, widthDp: Int, heightDp: Int): Boolean {
        val live = session ?: return false
        if (!live.resize(next, widthDp, heightDp)) return false
        input("resize")
        return true
    }

    fun watch(on: Boolean) {
        _watching.value = on
        if (on && session != null) wake("watch")
    }

    suspend fun await(seq: Long, semantics: Boolean): CompletableDeferred<SettledShot> {
        val reply = CompletableDeferred<SettledShot>()
        val last = lastShot
        when {
            session == null -> reply.completeExceptionally(IllegalStateException(CLOSED))
            last != null && last.inputSeq >= seq && (lastShotSemantics || !semantics) -> reply.complete(last)
            pacing == null -> try {
                reply.complete(shot(semantics, settled = true, claimed = true))
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                reply.completeExceptionally(e)
            }
            else -> waiters += Waiter(seq, semantics, now() + AGENT_WAIT_MS, reply)
        }
        return reply
    }

    fun dueInMs(): Long? {
        val at = nextAt ?: return null
        val due = waiters.minOfOrNull { it.deadline }?.let { minOf(it, at) } ?: at
        return (due - now()).coerceAtLeast(0)
    }

    suspend fun step() {
        val time = now()
        val at = nextAt ?: return
        if (at > time) return expire(time)
        val ticked = frame(time) ?: return
        next(ticked.pacing, ticked.step, time)
    }

    private fun current(): LiveSession = session ?: error(CLOSED)

    private fun input(reason: String, pointer: Boolean? = null): Long {
        inputSeq++
        dirty = true
        val time = now()
        _lastInputAt.value = time
        wake(reason, time)
        pacing!!.input(time, reason, pointer)
        return inputSeq
    }

    private fun wake(reason: String, time: Long = now()) {
        val pace = pacing
        if (pace != null) { pace.mark(time, reason); return }
        pacing = Pacing(time).also { it.mark(time, reason) }
        nextAt = time
    }

    private class Ticked(val pacing: Pacing, val step: Pacing.Step, val changed: Boolean)

    private suspend fun frame(time: Long, stepMs: Long? = null): Ticked? {
        val live = session ?: return null.also { rest() }
        val pace = pacing ?: Pacing(time).also { pacing = it }
        val drawn = tick(live, stepMs) ?: return null
        frameSeq++
        if (drawn.changed) dirty = true
        drawn.image?.let { lastImage = it; publish(it, rest = false) }
        val step = pace.record(drawn, time)
        if (step.rest) lastImage?.let { publish(it, rest = true) }
        return Ticked(pace, step, drawn.changed)
    }

    private suspend fun tick(live: LiveSession, stepMs: Long?): Frame? = try {
        live.tick(stepMs = stepMs)
    } catch (e: Throwable) {
        if (e is CancellationException) throw e
        log("프레임 루프 틱 실패: $e")
        close()
        null
    }

    private suspend fun next(pace: Pacing, step: Pacing.Step, time: Long) {
        when {
            step.settled -> settle(pace, settled = true)
            !_watching.value && pace.sinceInput(time) >= Pacing.UNWATCHED_MS -> settle(pace, settled = step.calm)
            else -> {
                nextAt = time + step.intervalMs
                if (step.calm && waiters.isNotEmpty()) answer(waiters.toList(), settled = true)
                expire(now())
            }
        }
    }

    private fun publish(img: Bitmap, rest: Boolean) {
        _screen.value = LiveFrame(++screenSeq, img, rest)
    }

    private suspend fun settle(pace: Pacing, settled: Boolean) {
        val claim = waiters.toList()
        waiters.clear()
        if (pace.changedAny || claim.isNotEmpty() || inputSeq > (lastShot?.inputSeq ?: 0)) {
            val shot = try {
                shot(claim.any { it.semantics }, settled, claimed = claim.isNotEmpty())
            } catch (e: Exception) {
                claim.forEach { it.reply.completeExceptionally(e) }
                if (e is CancellationException) throw e
                log("정착 그림 실패: $e")
                rest()
                return
            }
            claim.forEach { it.reply.complete(shot) }
            _shots.tryEmit(shot)
        } else report(pace, now())
        rest()
    }

    private suspend fun shot(semantics: Boolean, settled: Boolean, claimed: Boolean): SettledShot {
        val time = now()
        pacing?.let { report(it, time) }
        val shot = SettledShot(inputSeq, frameSeq, render(semantics), _report.value.stats, settled, claimed)
        lastShot = shot
        lastShotSemantics = semantics
        _latest.value = shot
        return shot
    }

    private suspend fun expire(time: Long) {
        val late = waiters.filter { it.deadline <= time }
        if (late.isNotEmpty()) answer(late, settled = false)
    }

    private suspend fun answer(those: List<Waiter>, settled: Boolean) {
        waiters -= those.toSet()
        val shown = try {
            shot(those.any { it.semantics }, settled, claimed = true)
        } catch (e: Throwable) {
            those.forEach { it.reply.completeExceptionally(e) }
            if (e is CancellationException) throw e
            return
        }
        those.forEach { it.reply.complete(shown) }
    }

    private fun report(pace: Pacing, time: Long) {
        _report.value = FrameReport(pace.stats(time), pace.trace.toList())
    }

    private fun rest() {
        pacing = null
        nextAt = null
    }

    private fun fail(cause: Exception) {
        waiters.forEach { it.reply.completeExceptionally(cause) }
        waiters.clear()
    }

    companion object {
        const val AGENT_WAIT_MS = 3_000L
        const val SEEK_FRAME_MS = 16L
        const val CATCH_UP_FRAMES = 15
        private const val CLOSED = "열린 라이브 세션이 없다"
    }
}
