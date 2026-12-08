package prevue.infrastructure.controller.browser

import prevue.application.port.MonotonicClock
import java.io.IOException
import java.io.OutputStream
import java.nio.charset.StandardCharsets.UTF_8
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import prevue.application.domain.model.LiveFrame
import prevue.application.lang.runCatchingCancellable
import prevue.application.port.PrevueDispatchers

internal data class StreamStats(
    val encoded: Long = 0,
    val encodeMs: Long = 0,
    val encoderDropped: Long = 0,
    val conflated: Long = 0,
    val subscribers: Int = 0,
    val sent: Long = 0,
) {
    fun toJson(): Map<String, Any?> = mapOf(
        "encoded" to encoded, "encodeMs" to encodeMs, "encoderDropped" to encoderDropped,
        "conflated" to conflated, "subscribers" to subscribers, "sent" to sent,
    )
}

internal class FrameStreamer(
    private val monotonic: MonotonicClock,
    screen: StateFlow<LiveFrame?>,
    watching: StateFlow<Boolean>,
    parent: CoroutineScope,
    private val log: (String) -> Unit,
    dispatchers: PrevueDispatchers,
) {
    private sealed interface Cmd
    private class Show(val frame: LiveFrame?) : Cmd
    private class Watch(val on: Boolean) : Cmd
    private class Subscribe(val out: OutputStream, val viewer: String?) : Cmd
    private class Unsubscribe(val sub: Subscriber) : Cmd
    private class Viewport(val viewer: String?, val width: Int?, val full: Int?) : Cmd
    private class Encoded(val e: FrameEncoder.Encoded) : Cmd

    private class Subscriber(val out: OutputStream, val viewer: String?) {
        var width: Int? = null
        var full: Int? = null
        val parts = Channel<FrameEncoder.Part>(Channel.CONFLATED)
        lateinit var job: Job
    }

    private val cmds = Channel<Cmd>(Channel.UNLIMITED)
    private val _stats = MutableStateFlow(StreamStats())
    val stats: StateFlow<StreamStats> = _stats
    val hasSubscribers: Boolean get() = _stats.value.subscribers > 0

    private val subscribers = ArrayList<Subscriber>()
    private var last: LiveFrame? = null
    private var lastPart: FrameEncoder.Part? = null
    private var lastSeq = 0L
    private var watched = false
    private val widest: Subscriber? get() = subscribers.filter { it.width != null }.maxByOrNull { it.width!! }
    private val fit: Pair<Int?, Int?> get() = widest.let { it?.width to it?.full }
    private var conflated = 0L
    private var sent = 0L
    private lateinit var writers: CoroutineScope
    private val write = dispatchers.io

    private val job = parent.launch(dispatchers.default.limitedParallelism(1, "prevue-frames") + CoroutineName("prevue-frames"), CoroutineStart.ATOMIC) {
        run(screen, watching, dispatchers.default)
    }

    fun subscribe(out: OutputStream, viewer: String? = null) { if (cmds.trySend(Subscribe(out, viewer)).isFailure) closeQuietly(out) }

    fun viewport(width: Int?, viewer: String? = null, full: Int? = null) {
        cmds.trySend(Viewport(viewer, width?.takeIf { it > 0 }, full?.takeIf { it > 0 }))
    }

    fun stop() { cmds.close(); job.cancel() }

    suspend fun awaitStopped() = job.join()

    private suspend fun run(screen: StateFlow<LiveFrame?>, watching: StateFlow<Boolean>, encode: CoroutineDispatcher) = coroutineScope {
        writers = this
        launch { screen.collect { cmds.trySend(Show(it)) } }
        launch { watching.collect { cmds.trySend(Watch(it)) } }
        val encoder = FrameEncoder(monotonic, this, encode, log) { cmds.trySend(Encoded(it)) }
        try {
            for (c in cmds) {
                handle(c, encoder)
                _stats.value = StreamStats(encoder.encoded, encoder.encodeMs, encoder.dropped, conflated, subscribers.size, sent)
            }
        } finally {
            encoder.close()
            cmds.close()
            while (true) {
                val c = cmds.tryReceive().getOrNull() ?: break
                if (c is Subscribe) closeQuietly(c.out)
            }
            dropSubscribers()
            _stats.value = _stats.value.copy(subscribers = 0)
        }
    }

    private fun handle(c: Cmd, encoder: FrameEncoder) {
        when (c) {
            is Show -> show(c.frame, encoder)
            is Watch -> {
                if (watched == c.on) return
                watched = c.on
                encoder.reset()
                if (c.on) submitLast(encoder) else dropSubscribers()
            }
            is Subscribe -> subscribe(c, encoder)
            is Unsubscribe -> resizingAfter(encoder) { if (subscribers.remove(c.sub)) drop(c.sub) }
            is Viewport -> resizingAfter(encoder) {
                subscribers.filter { it.viewer != null && it.viewer == c.viewer }.forEach { it.width = c.width; it.full = c.full }
            }
            is Encoded -> encoder.finished(c.e)?.let { part ->
                lastPart = part
                sent++
                for (s in subscribers) s.parts.trySend(part)
            }
        }
    }

    private fun subscribe(c: Subscribe, encoder: FrameEncoder) {
        val kept = subscribers.firstOrNull { c.viewer != null && it.viewer == c.viewer }
        replaceStreamOf(c.viewer)
        val sub = Subscriber(c.out, c.viewer).apply { width = kept?.width; full = kept?.full }
        lastPart?.let { sub.parts.trySend(it) }
        sub.job = writers.launch(write + CoroutineName("prevue-stream-out")) { pump(sub) }
        subscribers += sub
        submitLast(encoder)
    }

    private inline fun resizingAfter(encoder: FrameEncoder, change: () -> Unit) {
        val before = fit
        change()
        if (fit != before) submitLast(encoder)
    }

    private fun show(f: LiveFrame?, encoder: FrameEncoder) {
        if (f == null) { last = null; lastPart = null; encoder.reset(); return }
        val gap = f.seq - lastSeq - 1
        lastSeq = f.seq
        last = f
        if (!watched || subscribers.isEmpty()) return
        if (gap > 0) conflated += gap
        submit(encoder, f, png = f.rest)
    }

    private fun submitLast(encoder: FrameEncoder) {
        if (watched && subscribers.isNotEmpty()) last?.let { submit(encoder, it, png = true) }
    }

    private fun submit(encoder: FrameEncoder, frame: LiveFrame, png: Boolean) {
        val (width, full) = fit
        val ratio = if (width != null && full != null) width.toDouble() / full else null
        when {
            ratio == null -> encoder.submit(frame.image.toImage(), png, width)
            ratio >= FrameEncoder.FULL_RATIO -> encoder.submit(frame.image.toImage(), png, frame.image.fullWidth, exact = true)
            else -> encoder.submit(frame.image.toImage(), png, (frame.image.fullWidth * ratio).roundToInt(), exact = true)
        }
    }

    private suspend fun pump(sub: Subscriber) {
        try {
            sub.out.write("--$BOUNDARY\r\n$PART_HEAD".toByteArray(UTF_8))
            sub.out.flush()
            for (p in sub.parts) {
                sub.out.write(p.bytes)
                sub.out.write("\r\n--$BOUNDARY\r\n$PART_HEAD".toByteArray(UTF_8))
                sub.out.flush()
            }
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            cmds.trySend(Unsubscribe(sub))
        } finally {
            closeQuietly(sub.out)
        }
    }

    private fun replaceStreamOf(viewer: String?) {
        if (viewer == null) return
        val it = subscribers.iterator()
        while (it.hasNext()) it.next().takeIf { s -> s.viewer == viewer }?.let { s -> it.remove(); drop(s) }
    }

    private fun dropSubscribers() {
        for (s in subscribers) drop(s)
        subscribers.clear()
        lastPart = null
    }

    private fun drop(s: Subscriber) {
        s.parts.close()
        s.job.cancel()
        writers.launch(write, CoroutineStart.ATOMIC) { closeQuietly(s.out) }
    }

    private fun closeQuietly(out: OutputStream) {
        runCatchingCancellable { out.close() }.onFailure { if (it !is IOException) log("구독 연결을 닫지 못했다: $it") }
    }

    companion object {
        const val BOUNDARY = "prevueframe"
        const val PART_HEAD = "Content-Type: image/jpeg\r\n\r\n"
    }
}
