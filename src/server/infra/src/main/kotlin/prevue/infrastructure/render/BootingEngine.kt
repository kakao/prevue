package prevue.infrastructure.render

import prevue.application.domain.model.ResourceFile
import java.io.File
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import prevue.application.port.LiveSession
import prevue.application.port.LiveSessionFactory
import prevue.application.port.PreviewRenderer
import prevue.application.lang.PrevueDispatchers
import prevue.application.domain.model.RenderOutput
import prevue.application.domain.model.ResourceKey
import prevue.application.domain.model.ResourceLookup
import prevue.application.domain.model.ResourceEntry
import prevue.application.port.ResourceValues
import prevue.application.domain.model.PreviewSpec

@OptIn(ExperimentalCoroutinesApi::class)
internal class BootingEngine(
    private val scope: CoroutineScope,
    private val outDir: File,
    dispatchers: PrevueDispatchers,
    boot: () -> RenderEngine,
) : PreviewRenderer, LiveSessionFactory {
    override val outputLocation: String get() = outDir.absolutePath
    private class Booted(val engine: RenderEngine, val overlay: ResourceOverlay?)

    private val booted: Deferred<Booted> = scope.async(dispatchers.io + NonCancellable + CoroutineName("prevue-renderer-boot")) {
        boot().let { Booted(it, ResourceOverlay.install(it.renderer)) }
    }

    init {
        scope.launch(dispatchers.io + CoroutineName("prevue-chrome-warm")) { DeviceChromePainter(TimeGlyphs.ios).warm() }
    }

    private val ready: RenderEngine get() = booted.getCompleted().engine

    suspend fun await(): RenderEngine = booted.await().engine

    override suspend fun ready() { booted.await() }

    suspend fun close() {
        if (booted.isCompleted) bootedNow?.close() else abandon()
    }

    fun abandon() {
        booted.invokeOnCompletion { bootedNow?.closeUnstarted() }
    }

    override suspend fun show(p: PreviewSpec, ownLoader: Boolean): RenderOutput = await().show(p, ownLoader)
    override suspend fun showAside(p: PreviewSpec, tree: Boolean): RenderOutput = await().showAside(p, tree)
    override suspend fun open(p: PreviewSpec, interactive: Boolean, ownLoader: Boolean): LiveSession = await().open(p, interactive, ownLoader)
    override fun copyImage(out: RenderOutput, previewId: String): RenderOutput = ready.copyImage(out, previewId)
    override suspend fun codeChanged() = ready.codeChanged()
    override suspend fun patchLiterals(owner: String, values: Map<String, Any>): Boolean = ready.patchLiterals(owner, values)
    override fun dropLiterals(owners: Collection<String>) = ready.dropLiterals(owners)
    override suspend fun buildChanged() = ready.buildChanged()
    override fun forgetShapes() = ready.forgetShapes()
    override fun instances(p: PreviewSpec): List<String?> = ready.instances(p)
    override fun protect(keep: () -> Set<String>) { scope.launch { await().protect(keep) } }
    override suspend fun written(out: RenderOutput): RenderOutput = await().written(out)
    override suspend fun awaitWrites() = await().awaitWrites()
    override fun discard(out: RenderOutput) = RenderOutputs.discard(out)
    override fun lost(out: RenderOutput): Boolean = RenderOutputs.lost(out)

    private val bootedNow: RenderEngine? get() = if (booted.isCompleted && booted.getCompletionExceptionOrNull() == null) ready else null
    override val bootstrapMs: Long get() = bootedNow?.bootstrapMs ?: 0
    override val loaderGen: Int get() = bootedNow?.loaderGen ?: 0
    override val tasksOnLoader: Int get() = bootedNow?.tasksOnLoader ?: 0
    override val outBytes: Long get() = bootedNow?.outBytes ?: 0
    override val outMaxBytes: Long get() = bootedNow?.outMaxBytes ?: 0
    override val touchModeError: String? get() = bootedNow?.touchModeError

    val resources: ResourceValues = object : ResourceValues {
        private val overlay: ResourceOverlay get() = checkNotNull(booted.getCompleted().overlay)
        override suspend fun ready(): Boolean = booted.await().overlay != null
        override fun parse(file: ResourceFile, text: String): List<ResourceEntry>? = overlay.parse(file, text)
        override fun lookup(key: ResourceKey): ResourceLookup = overlay.lookup(key)
        override fun put(file: ResourceFile, text: String, keys: Collection<ResourceKey>): Boolean = overlay.put(file, text, keys)
    }
}
