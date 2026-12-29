package prevue.infrastructure.controller.browser

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import java.io.IOException
import java.io.OutputStream
import java.nio.charset.StandardCharsets.UTF_8
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.updateAndGet
import kotlinx.coroutines.launch
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.withTimeoutOrNull
import prevue.application.lang.runCatchingCancellable
import prevue.application.lang.PrevueDispatchers
import prevue.infrastructure.controller.http.EntryLog
import prevue.infrastructure.controller.http.Relay
import prevue.infrastructure.json.Json

@SingleIn(AppScope::class)
@Inject
internal class ViewerFeed(
    private val presenter: BrowserPresenter,
    private val relay: Relay,
    private val dispatchers: PrevueDispatchers,
    private val log: EntryLog,
) {
    private class Viewer(val out: OutputStream) {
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

    fun announceRestart() {
        val snapshot = feed.updateAndGet { it.copy(restarting = true) }
        for (v in snapshot.viewers.orEmpty()) v.ui.trySend(restartLine)
    }

    suspend fun flushRestart() {
        if (!feed.value.restarting) return
        val viewers = hangUpAll()
        withTimeoutOrNull(RESTART_FLUSH_MS) { viewers.forEach { it.done.join() } }
    }

    fun close() { hangUpAll() }

    private fun hangUpAll(): List<Viewer> =
        feed.getAndUpdate { it.copy(viewers = null) }.viewers.orEmpty().onEach(Viewer::hangUp)

    fun pushState(st: BrowserState) {
        val line = stateLine(st)
        val snapshot = feed.updateAndGet { it.copy(latest = line) }
        for (v in snapshot.viewers.orEmpty()) v.state.value = line
    }

    fun pushUi(ev: UiEvent) {
        val line = line(mapOf("type" to "ui", "event" to ev.toJson()))
        for (v in feed.value.viewers.orEmpty()) if (v.ui.trySend(line).isFailure) drop(v)
    }

    fun attach(out: OutputStream) {
        val v = Viewer(out)
        val snapshot = feed.updateAndGet { cur ->
            if (cur.viewers == null) cur else cur.copy(viewers = cur.viewers + v)
        }
        if (snapshot.restarting) v.ui.trySend(restartLine)
        if (snapshot.viewers == null) v.hangUp()
        else v.state.compareAndSet(null, snapshot.latest ?: stateLine(presenter.state.value))
        relay.scope.launch(dispatchers.io + CoroutineName("prevue-sse-out"), CoroutineStart.ATOMIC) { pump(v) }
    }

    fun stateJson(st: BrowserState): Map<String, Any?> = st.toJson() + ("boot" to boot)

    private fun stateLine(st: BrowserState) = line(mapOf("type" to "state", "state" to stateJson(st)))

    private fun line(ev: Map<String, Any?>) = ("data: " + Json.str(ev) + "\n\n").toByteArray(UTF_8)

    private suspend fun pump(v: Viewer) {
        try {
            coroutineScope {
                val stateLines = Channel<ByteArray>(Channel.CONFLATED)
                val forward = launch(start = CoroutineStart.UNDISPATCHED) {
                    v.state.filterNotNull().collect { stateLines.trySend(it) }
                }
                try {
                    while (true) {
                        val line = select<ByteArray?> {
                            stateLines.onReceiveCatching { it.getOrNull() }
                            v.ui.onReceiveCatching { it.getOrNull() }
                        } ?: break
                        v.out.write(line)
                        v.out.flush()
                    }
                    while (true) v.out.write(v.ui.tryReceive().getOrNull() ?: break)
                    v.out.flush()
                } finally {
                    forward.cancel()
                    stateLines.close()
                }
            }
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            if (e !is IOException) log("뷰어 연결에 쓰지 못했다: $e")
        } finally {
            drop(v)
            closeQuietly(v.out)
            v.done.complete(Unit)
        }
    }

    private fun drop(v: Viewer) {
        feed.update { if (it.viewers == null) it else it.copy(viewers = it.viewers - v) }
        v.hangUp()
    }

    private fun closeQuietly(out: OutputStream) {
        runCatchingCancellable { out.close() }.onFailure { if (it !is IOException) log("뷰어 연결을 닫지 못했다: $it") }
    }

    private companion object {
        const val UI_BACKLOG = 64
        const val RESTART_FLUSH_MS = 1_000L
    }
}
