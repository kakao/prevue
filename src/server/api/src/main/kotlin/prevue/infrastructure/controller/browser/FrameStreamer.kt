package prevue.infrastructure.controller.browser

import prevue.common.MonotonicClock
import java.nio.charset.StandardCharsets.UTF_8
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.launch
import prevue.domain.model.LiveFrame
import prevue.common.PrevueDispatchers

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
    private sealed interface Command
    private class Show(val frame: LiveFrame?) : Command
    private class Watch(val on: Boolean) : Command
    private class Subscribe(val subscriber: Subscriber) : Command
    private class Unsubscribe(val subscriber: Subscriber) : Command
    private class Viewport(val viewer: String?, val width: Int?) : Command
    private class Encoded(val result: FrameEncoder.Encoded) : Command

    private class Subscriber(val viewer: String?) {
        var width: Int? = null
        val parts = Channel<FrameEncoder.Part>(Channel.CONFLATED)

        fun drop() {
            parts.close()
            parts.tryReceive()
        }
    }

    private val commands = Channel<Command>(Channel.UNLIMITED)
    private val _stats = MutableStateFlow(StreamStats())
    val stats: StateFlow<StreamStats> = _stats
    val hasSubscribers: Boolean get() = _stats.value.subscribers > 0

    private val subscribers = ArrayList<Subscriber>()
    private var last: LiveFrame? = null
    private var lastPart: FrameEncoder.Part? = null
    private var lastSeq = 0L
    private var watched = false
    private val width: Int? get() = subscribers.mapNotNull { it.width }.maxOrNull()
    private var conflated = 0L
    private var sent = 0L

    private val job = parent.launch(dispatchers.default.limitedParallelism(1, "prevue-frames") + CoroutineName("prevue-frames"), CoroutineStart.ATOMIC) {
        run(screen, watching, dispatchers.default)
    }

    fun subscribe(viewer: String? = null): Flow<List<ByteArray>> = flow {
        val subscriber = Subscriber(viewer)
        if (commands.trySend(Subscribe(subscriber)).isFailure) return@flow
        try {
            emit(listOf(OPENING))
            for (part in subscriber.parts) emit(listOf(part.bytes, NEXT))
        } finally {
            commands.trySend(Unsubscribe(subscriber))
        }
    }

    fun viewport(width: Int?, viewer: String? = null) { commands.trySend(Viewport(viewer, width?.takeIf { it > 0 })) }

    fun stop() { commands.close(); job.cancel() }

    suspend fun awaitStopped() = job.join()

    private suspend fun run(screen: StateFlow<LiveFrame?>, watching: StateFlow<Boolean>, encode: CoroutineDispatcher) = coroutineScope {
        launch { screen.collect { commands.trySend(Show(it)) } }
        launch { watching.collect { commands.trySend(Watch(it)) } }
        val encoder = FrameEncoder(monotonic, this, encode, log) { commands.trySend(Encoded(it)) }
        try {
            for (command in commands) {
                handle(command, encoder)
                _stats.value = StreamStats(encoder.encoded, encoder.encodeMs, encoder.dropped, conflated, subscribers.size, sent)
            }
        } finally {
            encoder.close()
            commands.close()
            while (true) {
                val command = commands.tryReceive().getOrNull() ?: break
                if (command is Subscribe) command.subscriber.drop()
            }
            dropSubscribers()
            _stats.value = _stats.value.copy(subscribers = 0)
        }
    }

    private fun handle(command: Command, encoder: FrameEncoder) {
        when (command) {
            is Show -> show(command.frame, encoder)
            is Watch -> {
                if (watched == command.on) return
                watched = command.on
                encoder.reset()
                if (command.on) submitLast(encoder) else dropSubscribers()
            }
            is Subscribe -> join(command.subscriber, encoder)
            is Unsubscribe -> resizingAfter(encoder) { subscribers.remove(command.subscriber) }
            is Viewport -> resizingAfter(encoder) {
                subscribers.filter { it.viewer != null && it.viewer == command.viewer }.forEach { it.width = command.width }
            }
            is Encoded -> encoder.finished(command.result)?.let { part ->
                lastPart = part
                sent++
                for (subscriber in subscribers) subscriber.parts.trySend(part)
            }
        }
    }

    private fun join(subscriber: Subscriber, encoder: FrameEncoder) {
        subscriber.width = subscribers.firstOrNull { subscriber.viewer != null && it.viewer == subscriber.viewer }?.width
        replaceStreamOf(subscriber.viewer)
        lastPart?.let { subscriber.parts.trySend(it) }
        subscribers += subscriber
        submitLast(encoder)
    }

    private inline fun resizingAfter(encoder: FrameEncoder, change: () -> Unit) {
        val before = width
        change()
        if (width != before) submitLast(encoder)
    }

    private fun show(frame: LiveFrame?, encoder: FrameEncoder) {
        if (frame == null) { last = null; lastPart = null; encoder.reset(); return }
        val gap = frame.seq - lastSeq - 1
        lastSeq = frame.seq
        last = frame
        if (!watched || subscribers.isEmpty()) return
        if (gap > 0) conflated += gap
        encoder.submit(frame.image.toImage(), png = frame.rest, width)
    }

    private fun submitLast(encoder: FrameEncoder) {
        if (watched && subscribers.isNotEmpty()) last?.let { encoder.submit(it.image.toImage(), png = true, width) }
    }

    private fun replaceStreamOf(viewer: String?) {
        if (viewer == null) return
        subscribers.removeAll { subscriber -> (subscriber.viewer == viewer).also { if (it) subscriber.drop() } }
    }

    private fun dropSubscribers() {
        subscribers.forEach(Subscriber::drop)
        subscribers.clear()
        lastPart = null
    }

    companion object {
        private const val BOUNDARY = "prevueframe"
        private const val HEAD = "--$BOUNDARY\r\nContent-Type: image/jpeg\r\n\r\n"
        const val CONTENT_TYPE = "multipart/x-mixed-replace; boundary=$BOUNDARY"
        val OPENING = HEAD.toByteArray(UTF_8)
        val NEXT = "\r\n$HEAD".toByteArray(UTF_8)
    }
}
