package prevue.infrastructure.controller.browser

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import java.nio.charset.StandardCharsets.UTF_8
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.updateAndGet
import kotlinx.coroutines.launch
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.withTimeoutOrNull
import prevue.infrastructure.json.Json

@SingleIn(AppScope::class)
@Inject
internal class ViewerFeed(
    private val presenter: BrowserPresenter,
) {
    private class Viewer {
        val state = MutableStateFlow<ByteArray?>(null)
        val ui = Channel<ByteArray>(UI_BACKLOG)
        val done = CompletableDeferred<Unit>()
        fun hangUp() { ui.close() }
    }

    private data class Snapshot(val viewers: List<Viewer>?, val latest: ByteArray?, val restarting: Boolean = false)

    private val feed = MutableStateFlow(Snapshot(emptyList(), null))
    private val boot = UUID.randomUUID().toString()
    private val restartLine = line(mapOf("type" to "ui", "event" to mapOf("kind" to "restart")))

    val viewerCount get() = feed.value.viewers.orEmpty().size

    suspend fun current() = stateJson(presenter.current())

    fun announceRestart() {
        val snapshot = feed.updateAndGet { it.copy(restarting = true) }
        for (viewer in snapshot.viewers.orEmpty()) viewer.ui.trySend(restartLine)
    }

    suspend fun flushRestart() {
        if (!feed.value.restarting) return
        val viewers = hangUpAll()
        withTimeoutOrNull(RESTART_FLUSH_MS) { viewers.forEach { it.done.join() } }
    }

    fun close() { hangUpAll() }

    private fun hangUpAll(): List<Viewer> =
        feed.getAndUpdate { it.copy(viewers = null) }.viewers.orEmpty().onEach(Viewer::hangUp)

    fun pushState(state: BrowserState) {
        val line = stateLine(state)
        val snapshot = feed.updateAndGet { it.copy(latest = line) }
        for (viewer in snapshot.viewers.orEmpty()) viewer.state.value = line
    }

    fun pushUi(event: UiEvent) {
        val line = line(mapOf("type" to "ui", "event" to event.toJson()))
        for (viewer in feed.value.viewers.orEmpty()) if (viewer.ui.trySend(line).isFailure) drop(viewer)
    }

    fun subscribe(): Flow<List<ByteArray>> = flow {
        val viewer = join()
        try {
            lines(viewer) { emit(listOf(it)) }
        } finally {
            drop(viewer)
            viewer.done.complete(Unit)
        }
    }

    private fun join(): Viewer {
        val viewer = Viewer()
        val snapshot = feed.updateAndGet { current ->
            if (current.viewers == null) current else current.copy(viewers = current.viewers + viewer)
        }
        if (snapshot.restarting) viewer.ui.trySend(restartLine)
        if (snapshot.viewers == null) viewer.hangUp()
        else viewer.state.compareAndSet(null, snapshot.latest ?: stateLine(presenter.state.value))
        return viewer
    }

    private fun stateJson(state: BrowserState): Map<String, Any?> = state.toJson() + ("boot" to boot)

    private fun stateLine(state: BrowserState) = line(mapOf("type" to "state", "state" to stateJson(state)))

    private fun line(message: Map<String, Any?>) = ("data: " + Json.str(message) + "\n\n").toByteArray(UTF_8)

    private suspend fun lines(viewer: Viewer, emit: suspend (ByteArray) -> Unit) = coroutineScope {
        val stateLines = Channel<ByteArray>(Channel.CONFLATED)
        val forward = launch(start = CoroutineStart.UNDISPATCHED) {
            viewer.state.filterNotNull().collect { stateLines.trySend(it) }
        }
        try {
            while (true) {
                val line = select<ByteArray?> {
                    stateLines.onReceiveCatching { it.getOrNull() }
                    viewer.ui.onReceiveCatching { it.getOrNull() }
                } ?: break
                emit(line)
            }
            while (true) emit(viewer.ui.tryReceive().getOrNull() ?: break)
        } finally {
            forward.cancel()
            stateLines.close()
        }
    }

    private fun drop(viewer: Viewer) {
        feed.update { if (it.viewers == null) it else it.copy(viewers = it.viewers - viewer) }
        viewer.hangUp()
    }

    private companion object {
        const val UI_BACKLOG = 64
        const val RESTART_FLUSH_MS = 1_000L
    }
}
