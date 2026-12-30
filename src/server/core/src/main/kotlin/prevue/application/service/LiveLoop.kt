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

    suspend fun open(p: PreviewSpec, interactive: Boolean, ownLoader: Boolean = false): PendingRender {
        close()
        val s = sessions.open(p, interactive, ownLoader)
        if (!s.opened.out.ok) { closeQuietly(s); return s.opened }
        session = s
        dirty = false
        lastShot = null
        wake("open")
        return s.opened
    }

    suspend fun ensure(p: PreviewSpec, interactive: Boolean): PendingRender? = if (session?.preview == p) null else open(p, interactive)

    suspend fun close() {
        val s = session ?: return
        session = null
        _latest.value = null
        _screen.value = null
        rest()
        fail(IllegalStateException(CLOSED))
        closeQuietly(s)
    }

    private suspend fun closeQuietly(s: LiveSession) = withContext(NonCancellable) {
        runCatchingCancellable { s.close() }.onFailure { log("세션을 닫지 못했다: $it") }
    }

    suspend fun renderAt(p: PreviewSpec, ms: Long): PendingRender {
        close()
        val s = sessions.open(p, interactive = false, ownLoader = true)
        try {
            return if (s.opened.out.ok) s.renderAt(ms) else s.opened
        } finally {
            closeQuietly(s)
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
        val s = current()
        val seq = input("wheel")
        return seq to s.scroll(x, y, dx, dy)
    }

    data class WheelResult(val seq: Long, val ok: Boolean, val delivery: InputDelivery)

    suspend fun seek(x: Int, y: Int, dx: Float, dy: Float, pieces: Int, rider: Rider): WheelResult {
        val s = current()
        val seq = input("wheel")
        val sample = suspend { rider.frame(s) }
        for (i in 0 until pieces) {
            if (!s.scroll(x, y, dx / pieces, dy / pieces)) {
                return WheelResult(seq, false, if (i == 0) InputDelivery.UNKNOWN else InputDelivery.SENT)
            }
            // 외부: Compose의 휠 스크롤은 프레임 시계로 이어 가는 애니메이션이라 조각 사이에 프레임이 돌아야 움직인다
            frame(now(), SEEK_FRAME_MS) ?: return WheelResult(seq, false, InputDelivery.SENT)
            sample()
            if (rider.stop(s) { catchUp(sample) }) break
        }
        val ended = s.scroll(x, y, 0f, 0f)
        catchUp(sample)
        return WheelResult(seq, ended, InputDelivery.SENT)
    }

    private suspend fun catchUp(each: suspend () -> Unit) {
        var still = 0
        repeat(CATCH_UP_FRAMES) {
            if (still >= 2) return
            val f = frame(now(), SEEK_FRAME_MS) ?: return
            each()
            still = if (f.changed) 0 else still + 1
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
        val t = now()
        val at = nextAt ?: return
        if (at > t) return expire(t)
        val f = frame(t) ?: return
        next(f.pacing, f.step, t)
    }

    private fun current(): LiveSession = session ?: error(CLOSED)

    private fun input(reason: String, pointer: Boolean? = null): Long {
        inputSeq++
        dirty = true
        val t = now()
        _lastInputAt.value = t
        wake(reason, t)
        pacing!!.input(t, reason, pointer)
        return inputSeq
    }

    private fun wake(reason: String, t: Long = now()) {
        val p = pacing
        if (p != null) { p.mark(t, reason); return }
        pacing = Pacing(t).also { it.mark(t, reason) }
        nextAt = t
    }

    private class Ticked(val pacing: Pacing, val step: Pacing.Step, val changed: Boolean)

    private suspend fun frame(t: Long, stepMs: Long? = null): Ticked? {
        val s = session ?: return null.also { rest() }
        val p = pacing ?: Pacing(t).also { pacing = it }
        val f = tick(s, stepMs) ?: return null
        frameSeq++
        if (f.changed) dirty = true
        f.image?.let { lastImage = it; publish(it, rest = false) }
        val step = p.record(f, t)
        if (step.rest) lastImage?.let { publish(it, rest = true) }
        return Ticked(p, step, f.changed)
    }

    private suspend fun tick(s: LiveSession, stepMs: Long?): Frame? = try {
        s.tick(stepMs = stepMs)
    } catch (e: Throwable) {
        if (e is CancellationException) throw e
        log("프레임 루프 틱 실패: $e")
        close()
        null
    }

    private suspend fun next(p: Pacing, step: Pacing.Step, t: Long) {
        when {
            step.settled -> settle(p, settled = true)
            !_watching.value && p.sinceInput(t) >= Pacing.UNWATCHED_MS -> settle(p, settled = step.calm)
            else -> {
                nextAt = t + step.intervalMs
                if (step.calm && waiters.isNotEmpty()) answer(waiters.toList(), settled = true)
                expire(now())
            }
        }
    }

    private fun publish(img: Bitmap, rest: Boolean) {
        _screen.value = LiveFrame(++screenSeq, img, rest)
    }

    private suspend fun settle(p: Pacing, settled: Boolean) {
        val claim = waiters.toList()
        waiters.clear()
        if (p.changedAny || claim.isNotEmpty() || inputSeq > (lastShot?.inputSeq ?: 0)) {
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
        } else report(p, now())
        rest()
    }

    private suspend fun shot(semantics: Boolean, settled: Boolean, claimed: Boolean): SettledShot {
        val t = now()
        pacing?.let { report(it, t) }
        val shot = SettledShot(inputSeq, frameSeq, render(semantics), _report.value.stats, settled, claimed)
        lastShot = shot
        lastShotSemantics = semantics
        _latest.value = shot
        return shot
    }

    private suspend fun expire(t: Long) {
        val late = waiters.filter { it.deadline <= t }
        if (late.isNotEmpty()) answer(late, settled = false)
    }

    private suspend fun answer(those: List<Waiter>, settled: Boolean) {
        waiters -= those.toSet()
        val s = try {
            shot(those.any { it.semantics }, settled, claimed = true)
        } catch (e: Throwable) {
            those.forEach { it.reply.completeExceptionally(e) }
            if (e is CancellationException) throw e
            return
        }
        those.forEach { it.reply.complete(s) }
    }

    private fun report(p: Pacing, t: Long) {
        _report.value = FrameReport(p.stats(t), p.trace.toList())
    }

    private fun rest() {
        pacing = null
        nextAt = null
    }

    private fun fail(e: Exception) {
        waiters.forEach { it.reply.completeExceptionally(e) }
        waiters.clear()
    }

    companion object {
        const val AGENT_WAIT_MS = 3_000L
        const val SEEK_FRAME_MS = 16L
        const val CATCH_UP_FRAMES = 15
        private const val CLOSED = "열린 라이브 세션이 없다"
    }
}
