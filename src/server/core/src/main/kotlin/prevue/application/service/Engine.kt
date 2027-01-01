package prevue.application.service

import prevue.domain.model.TextEntry
import prevue.application.port.LiveLook
import prevue.domain.model.Cover
import prevue.domain.model.Popup
import prevue.domain.model.ViewNode
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.selects.onTimeout
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.withContext
import prevue.domain.model.PreviewSpec
import prevue.common.runCatchingCancellable
import prevue.application.port.EngineLog
import prevue.application.port.LiveSessionFactory
import prevue.common.MonotonicClock
import prevue.common.PrevueDispatchers
import prevue.application.port.PendingRender
import prevue.application.port.PreviewRenderer
import prevue.domain.model.RenderOutput
import prevue.domain.model.LiveFrame
import prevue.domain.model.FrameReport

@SingleIn(AppScope::class)
@Inject
class Engine(
    private val renderer: PreviewRenderer,
    sessions: LiveSessionFactory,
    scope: CoroutineScope,
    dispatchers: PrevueDispatchers,
    private val clock: MonotonicClock,
    private val log: EngineLog,
) {
    private val inbox = Channel<Command<*>>(Channel.UNLIMITED) { it.reply.cancel() }
    private val running = MutableStateFlow(false)
    private val loop = LiveLoop(sessions, clock::nowMs, log::invoke)

    init {
        scope.launch(dispatchers.io.limitedParallelism(1, "prevue-engine") + CoroutineName("prevue-engine")) {
            try {
                renderer.ready()
                while (isActive) {
                    val command = next() ?: continue
                    if (!isActive) { command.reply.cancel(); break }
                    command.run()
                }
            } finally {
                inbox.cancel()
                withContext(NonCancellable) { loop.close() }
            }
        }
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    private suspend fun next(): Command<*>? {
        inbox.tryReceive().getOrNull()?.let { return it }
        val wait = loop.dueInMs() ?: return inbox.receive()
        if (wait <= 0) { step(); return null }
        return select {
            inbox.onReceive { it }
            onTimeout(wait) { step(); null }
        }
    }

    private suspend fun step() {
        try {
            loop.step()
        } catch (e: Throwable) {
            if (e is CancellationException) throw e
            log("프레임 루프가 멈췄다 — 세션을 닫는다: $e")
            runCatchingCancellable { loop.close() }.onFailure { log("세션을 닫지 못했다: $it") }
        }
    }

    private inner class Command<T>(private val block: suspend () -> T) {
        val reply = CompletableDeferred<T>()

        private suspend fun execute(): T {
            running.value = true
            try { return block() } finally { running.value = false }
        }

        suspend fun run() {
            if (reply.isCancelled) return
            try {
                reply.complete(execute())
            } catch (e: CancellationException) {
                reply.cancel(e)
                throw e
            } catch (e: Throwable) {
                reply.completeExceptionally(e)
            }
        }
    }

    private suspend fun <T> call(block: suspend () -> T): T {
        val command = Command(block)
        inbox.send(command)
        try {
            return command.reply.await()
        } catch (e: CancellationException) {
            command.reply.cancel()
            throw e
        }
    }

    val busy: Boolean get() = running.value
    val screen: StateFlow<LiveFrame?> get() = loop.screen
    val shots: SharedFlow<SettledShot> get() = loop.shots
    val watching: StateFlow<Boolean> get() = loop.watching
    val frames: StateFlow<FrameReport> get() = loop.report
    val unrecorded: SettledShot? get() = loop.unrecorded
    fun take(shot: SettledShot): Boolean = loop.take(shot)

    private var drewOnce = false

    suspend fun show(preview: PreviewSpec, interactive: Boolean = false, ownLoader: Boolean = false): PendingRender = call {
        drewOnce = true
        loop.close()
        if (interactive) loop.open(preview, interactive = true) else renderer.show(preview, ownLoader)
    }
    suspend fun showAside(preview: PreviewSpec, tree: Boolean = false): PendingRender = call { drewOnce = true; renderer.showAside(preview, tree) }
    suspend fun warmIfCold(preview: PreviewSpec): PendingRender? = call { if (drewOnce) null else { drewOnce = true; renderer.showAside(preview) } }
    fun keepImage(out: RenderOutput, previewId: String): PendingRender = renderer.copyImage(out, previewId)
    fun msSinceInput(): Long = loop.lastInputAt.value?.let { clock.nowMs() - it } ?: Long.MAX_VALUE
    suspend fun rerender(preview: PreviewSpec): PendingRender = call {
        drewOnce = true
        if (loop.preview != null) loop.look(false).pending else renderer.show(preview)
    }
    suspend fun renderAt(preview: PreviewSpec, ms: Long): PendingRender = call { drewOnce = true; loop.renderAt(preview, ms) }
    suspend fun closeSession() = call { loop.close() }
    suspend fun codeChanged() = call { loop.close(); renderer.codeChanged() }
    suspend fun patchLiterals(owner: String, values: Map<String, Any>): Boolean = call { renderer.patchLiterals(owner, values) }
    suspend fun dropLiterals(owners: Collection<String>) = call { renderer.dropLiterals(owners) }
    suspend fun buildChanged() = call { loop.close(); renderer.buildChanged() }
    suspend fun forgetShapes() = call { renderer.forgetShapes() }
    suspend fun instances(found: List<PreviewSpec>): Map<PreviewSpec, List<String?>> =
        if (found.none { it.methodParams.isNotEmpty() }) found.associateWith { listOf(null) } else call { found.associateWith(renderer::instances) }

    suspend fun ensure(preview: PreviewSpec, interactive: Boolean): PendingRender? = call { drewOnce = true; loop.ensure(preview, interactive) }
    suspend fun resize(next: PreviewSpec, widthDp: Int, heightDp: Int): Boolean = call { loop.resize(next, widthDp, heightDp) }
    suspend fun changed(): Boolean = call { loop.changed }
    suspend fun look(semantics: Boolean = false): LiveLook = call { loop.look(semantics) }
    suspend fun cover(target: ViewNode, x: Int, y: Int): Cover = call { loop.cover(target, x, y) }
    suspend fun popupAt(x: Int, y: Int): Popup? = call { loop.popupAt(x, y) }
    suspend fun touch(type: String, x: Int, y: Int): Long = call { loop.touch(type, x, y) }
    suspend fun type(text: String): Pair<Long, TextEntry> = call { loop.type(text) }
    suspend fun wheel(x: Int, y: Int, dx: Float, dy: Float): Pair<Long, Boolean> = call { loop.wheel(x, y, dx, dy) }
    internal suspend fun seek(x: Int, y: Int, dx: Float, dy: Float, pieces: Int, rider: LiveLoop.Rider): LiveLoop.WheelResult =
        call { loop.seek(x, y, dx, dy, pieces, rider) }
    suspend fun watch(on: Boolean) = call { loop.watch(on) }
    suspend fun settled(seq: Long, semantics: Boolean = false): SettledShot = call { loop.await(seq, semantics) }.await()
    suspend fun settledLatest(semantics: Boolean = false): SettledShot = call { loop.await(loop.lastInput, semantics) }.await()

    suspend fun awaitWrites() = renderer.awaitWrites()
    fun discard(out: RenderOutput) = renderer.discard(out)
    fun lost(out: RenderOutput): Boolean = renderer.lost(out)
}
