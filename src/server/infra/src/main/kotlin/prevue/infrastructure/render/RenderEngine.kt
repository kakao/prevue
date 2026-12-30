package prevue.infrastructure.render

import prevue.domain.model.TextEntry
import prevue.domain.model.TypeResult
import prevue.domain.model.InputDelivery
import prevue.application.port.LiveLook
import prevue.domain.model.Cover
import prevue.domain.model.ViewNode
import prevue.common.MonotonicClock
import com.android.resources.ResourceFolderType
import com.android.tools.configurations.Configuration
import com.android.tools.render.RenderEnvironmentBootstrapper
import com.android.tools.render.Renderer
import com.android.tools.rendering.RenderLogger
import com.android.tools.rendering.RenderResult
import com.android.tools.rendering.RenderService
import com.android.tools.rendering.RenderTask
import com.android.tools.rendering.parsers.RenderXmlFileSnapshot
import java.io.File
import java.util.concurrent.TimeoutException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import prevue.common.runCatchingCancellable
import prevue.infrastructure.dump.ClasspathSpec
import prevue.domain.model.EdgeToEdge
import prevue.domain.model.ListState
import prevue.domain.model.LiveTree
import prevue.domain.model.PreviewSpec
import prevue.domain.model.Popup
import prevue.domain.model.SemanticNode
import prevue.domain.model.Phrase
import prevue.domain.model.phrase
import prevue.domain.model.FailureKind
import prevue.domain.model.Frame
import prevue.common.PrevueDispatchers
import prevue.application.port.LiveSession as SessionPort
import prevue.application.port.LiveSessionFactory
import prevue.application.port.PreviewRenderer
import prevue.application.port.RendererMeter
import prevue.domain.model.RenderOutput
import prevue.application.port.PendingRender

internal class RenderEngine(
    private val monotonic: MonotonicClock,
    private val spec: ClasspathSpec,
    private val layoutlibDir: File,
    private val outDir: File,
    dispatchers: PrevueDispatchers,
    private val resourceApk: File = File(spec.resourceApkPath),
) : PreviewRenderer, RendererMeter, LiveSessionFactory {
    override val outputLocation: String get() = outDir.absolutePath
    val renderer: Renderer
    override val bootstrapMs: Long
    private val renderService: RenderService
    private val baseConfiguration: Configuration
    private val resourceIds: ResourceIds
    private val appTargetSdk = ApkManifest.targetSdk(resourceApk)
    private val sessionSurfaces: SessionSurfaces
    private val disposal: SessionDisposal

    var preloadNext: Boolean = true
    private val loaderCount = MutableStateFlow(LoaderCount(0, 0))
    override val loaderGen: Int get() = loaderCount.value.gen
    override val tasksOnLoader: Int get() = loaderCount.value.tasks
    private val fonts = File(layoutlibDir, "data/fonts")
    private val artifacts = RenderArtifactStore(monotonic, outDir, dispatchers)
    private val chrome = DeviceChromePainter.of(fonts)
    private val outputs = RenderOutputs(monotonic, artifacts, chrome, spec) { blank, why, on -> loaders.reportBlank(blank, why, on, loaderGen, tasksOnLoader) }
    override var outMaxBytes: Long by artifacts::maxBytes
    override val outBytes: Long get() = artifacts.bytes
    override fun protect(keep: () -> Set<String>) = artifacts.protect(keep)

    private val loaders: SharedLoaders
    private val literals = LiteralLedger()
    private val elements by lazy { PreviewElements(renderer.module, spec.renderOverlay) { loaders.current } }

    private var live: LayoutlibSession? = null
    var renderTimeoutSec: Long = 30

    private val watch = RenderThreadWatch(monotonic)
    val lost: StateFlow<Lost?> get() = watch.lost
    private val lostThread: Phrase? get() = watch.reason

    private val touchMode = MutableStateFlow<String?>(null)
    override val touchModeError: String? get() = touchMode.value
    private var scrollBroken: String? = null

    private val lazyListReader = LazyListReader()
    private val semanticsReader = SemanticsReader()
    private val touchReceivers = TouchReceivers()
    private val ripples = RippleCalmer { System.err.println("[prevue] $it") }
    val calmedRipples: Int get() = ripples.calmed
    private val stretch = StretchCalmer(log = { System.err.println("[prevue] $it") })
    val stilledStretches: Int get() = stretch.stilled

    init {
        val startNs = monotonic.nowNs()
        renderer = RenderEnvironmentBootstrapper(
            fonts.absolutePath, resourceApk.absolutePath, spec.namespace,
            spec.classPath, spec.projectClassPath, layoutlibDir.absolutePath, spec.resourceDirs, spec.rClassJars,
        ).bootstrap()
        bootstrapMs = monotonic.elapsedMs(startNs)
        val surfaces = try { RendererSurfaces(renderer).opened() } catch (e: RendererMismatch) { renderer.close(); throw e }
        renderService = surfaces.renderService.value
        baseConfiguration = surfaces.baseConfiguration.value
        resourceIds = ResourceIds(renderer, surfaces)
        sessionSurfaces = surfaces.session
        disposal = SessionDisposal(surfaces.session)
        loaders = SharedLoaders(spec, surfaces)
        outDir.mkdirs()
    }

    internal val cacheHits: Long get() = loaders.cacheHits

    override suspend fun codeChanged() { elements.codeChanged(); loaders.codeChanged(); outputs.afterBuild = false }

    override suspend fun patchLiterals(owner: String, values: Map<String, Any>): Boolean {
        if (!preloadNext) { literals.record(owner, values); return true }
        val loader = loaders.current ?: return false
        if (runCatchingCancellable { Class.forName(owner, false, loader) }.isFailure) return false
        val before = literals.snapshot(owner)
        literals.record(owner, values)
        val err = literals.applyTo(loader) ?: return true
        literals.restore(owner, before)
        loaders.buildChanged()
        codeChanged()
        System.err.println("[prevue] 리터럴 값을 넣지 못했다 — 컴파일로 간다: $err")
        return false
    }

    override fun dropLiterals(owners: Collection<String>) {
        if (literals.drop(owners)) loaders.buildChanged()
    }

    override suspend fun buildChanged() {
        elements.codeChanged()
        loaders.buildChanged()
        outputs.afterBuild = true
        forgetShapes()
    }

    override fun forgetShapes() = elements.forgetAll()

    override suspend fun awaitWrites() = artifacts.awaitWrites()
    override fun discard(out: RenderOutput) = RenderOutputs.discard(out)
    override fun lost(out: RenderOutput): Boolean = RenderOutputs.lost(out)

    override fun instances(p: PreviewSpec): List<String?> = elements.instances(p)

    override suspend fun show(p: PreviewSpec, ownLoader: Boolean): PendingRender = render(p, interactive = false, ownLoader)

    override suspend fun open(p: PreviewSpec, interactive: Boolean, ownLoader: Boolean): SessionPort {
        val pending = render(p, interactive, ownLoader)
        return Handle(live.takeIf { pending.out.ok }, pending)
    }

    private suspend fun render(preview: PreviewSpec, interactive: Boolean, ownLoader: Boolean): PendingRender {
        if (lostThread != null) return lostOutput(preview)
        val ph = mutableMapOf<String, Long>()
        val startNs = monotonic.nowNs()
        disposeLive()
        ph["disposeMs"] = monotonic.elapsedMs(startNs)
        val own = interactive || ownLoader
        val started = when (val start = start(preview, ph, SharedLoaders.Role.LIVE, usePrivate = own || !preloadNext, counted = !own)) {
            is Start.Ready -> start
            is Start.Failed -> return start.out
        }
        live = started.session
        if (ownLoader && !interactive) started.session.stepDelays()
        scrollBroken = null
        return if (interactive) renderInteractive(started.timing) else renderLive(started.timing)
    }

    override suspend fun showAside(p: PreviewSpec, tree: Boolean): PendingRender {
        if (lostThread != null) return lostOutput(p)
        val usePrivate = !preloadNext || live?.task?.classLoader?.let { it === loaders.current } == true
        val started = when (val start = start(p, mutableMapOf(), SharedLoaders.Role.ASIDE, usePrivate, counted = true)) {
            is Start.Ready -> start
            is Start.Failed -> return start.out
        }
        try {
            return renderOn(started.session, started.timing, tree = if (tree) TreeOut.WRITTEN else TreeOut.NONE)
        } finally {
            if (lostThread == null) dispose(started.session)
        }
    }

    override fun copyImage(out: RenderOutput, previewId: String): PendingRender = artifacts.copyImage(out, previewId)

    private fun layoutFor(preview: PreviewSpec, ph: MutableMap<String, Long>): Pair<Configuration, String>? {
        val startNs = monotonic.nowNs()
        val element = elements.element(preview)
        val cfg = baseConfiguration.clone()
        Shim.applyTo(element, cfg, preview.params["device"])
        cfg.setEdgeToEdge(preview.params[EdgeToEdge.PARAM] == "true" || appTargetSdk >= 35)
        val layouts = elements.layouts(preview) { element.resolveXmlLayouts().toList() }
        ph["elementMs"] = monotonic.elapsedMs(startNs)
        if (layouts.isEmpty()) return null
        return cfg to layouts[preview.paramIndex.coerceIn(0, layouts.size - 1)]
    }

    private sealed interface Start {
        class Ready(val session: LayoutlibSession, val timing: RenderTiming) : Start
        class Failed(val out: PendingRender) : Start
    }

    private suspend fun start(preview: PreviewSpec, ph: MutableMap<String, Long>, role: SharedLoaders.Role, usePrivate: Boolean, counted: Boolean): Start {
        val t0 = monotonic.nowNs()
        val (cfg, xml) = layoutFor(preview, ph) ?: return Start.Failed(failedBefore(preview, phrase("render.noInstances")))
        val logger = RenderLogger()
        val lease = RendererLease()
        var handedOver = false
        try {
            val tb = monotonic.nowNs()
            val task = when (val built = buildTask(preview, cfg, logger, lease, role, usePrivate)) {
                is Built.Task -> built.task
                is Built.Failed -> return Start.Failed(built.out)
            }
            ph["buildMs"] = monotonic.elapsedMs(tb)
            val loader = loaders.track(task, lease)
            loader?.let(literals::applyTo)?.let { why -> return Start.Failed(failedBefore(preview, phrase("render.literalsNotApplied", "why" to why))) }
            val fresh = usePrivate || loader !== loaders.current
            if (!usePrivate) loaders.current = loader
            task.setTimeout(renderTimeoutSec * 1000)
            task.setXmlFile(RenderXmlFileSnapshot(renderer.project, "layout.xml", ResourceFolderType.LAYOUT, xml))
            val session = LayoutlibSession(monotonic, preview, task, lease, logger, sessionSurfaces, chrome) { renderTimeoutSec }
            val timing = RenderTiming(monotonic.elapsedMs(t0), 0, fresh, ph)
            if (counted) countTask()
            resourceIds.registeredByFirstLoader()
            return Start.Ready(session, timing).also { handedOver = true }
        } finally {
            if (!handedOver) lease.releaseQuietly()
        }
    }

    private sealed interface Built {
        class Task(val task: RenderTask) : Built
        class Failed(val out: PendingRender) : Built
    }

    private suspend fun buildTask(
        preview: PreviewSpec, cfg: Configuration, logger: RenderLogger, lease: RendererLease, role: SharedLoaders.Role, usePrivate: Boolean,
    ): Built {
        val before = RenderTiming.failedBeforeRender(true)
        return try {
            val task = loaders.building(if (usePrivate) SharedLoaders.Role.ISOLATED else role) {
                lease.build(renderService.taskBuilder(renderer.module, cfg, logger))
            }
            if (task != null) Built.Task(LayoutlibBars.decorated(task, preview))
            else Built.Failed(failedBefore(preview, phrase("render.taskNotCreated", "why" to logger.messages.joinToString { it.html })))
        } catch (e: Exception) {
            val why = phrase("render.taskFailed", "why" to e)
            Built.Failed(if (hung(preview)) lostOutput(preview) else outputs.failed(preview, FailureKind.EXCEPTION, why, before))
        }
    }

    private fun countTask() {
        val fresh = preloadNext && loaders.currentEmpty
        if (fresh) loaders.claimedForNewGeneration()
        val now = loaderCount.value
        loaderCount.value = if (fresh) LoaderCount(now.gen + 1, 1) else now.copy(tasks = now.tasks + 1)
    }

    private suspend fun renderInteractive(timing: RenderTiming): PendingRender {
        val (pending, attachError) = TouchModeWindow.attach { renderLive(timing) }
        if (pending.out.ok) touchMode.value = live?.ensureTouchMode(attachError) ?: attachError
        return pending
    }

    private inner class Handle(private val session: LayoutlibSession?, override val opened: PendingRender) : SessionPort {
        override val preview: PreviewSpec get() = session?.preview ?: opened.out.preview

        private fun l(): LayoutlibSession = session?.takeIf { it === live } ?: error(lostThread?.text ?: CLOSED)

        override suspend fun look(semantics: Boolean): LiveLook {
            val layoutlib = l()
            outputs.forgetTree()
            val pending = renderLive(RenderTiming(0, 0, false), relayout = true)
            val nodes = ViewInfoJson.nodes(outputs.lastCompose)
            val raws = lazyListReader.readIn(layoutlib, outputs.lastAdapter)
            held = raws.map { it.handle }
            val (lists, states) = LazyListPlacement.placeAll(raws, nodes)
            return LiveLook(pending, LiveTree(pending.out.width, pending.out.height, nodes, lists, states, if (semantics) semantics() else emptyList()))
        }

        private var held: List<LazyListReflection.Handle> = emptyList()
        override fun lists(): List<ListState> = LazyListPlacement.unplaced(lazyListReader.rereadIn(l(), held))
        override fun semantics(): List<SemanticNode> = semanticsReader.readIn(l())
        override fun cover(target: ViewNode, x: Int, y: Int): Cover = touchReceivers.cover(l(), outputs.lastTree, target, x, y)
        override fun popupAt(x: Int, y: Int): Popup? = l().popupAt(x, y)
        override fun scroll(x: Int, y: Int, dx: Float, dy: Float): Boolean {
            val layoutlib = l()
            if (scrollBroken != null) return false
            layoutlib.anchor()
            return try {
                stretch.still { layoutlib.wheel(layoutlib.viewRoot() ?: error(NO_ROOT), x, y, dx, dy) }
                true
            } catch (e: Exception) {
                scrollBroken = e.toString()
                System.err.println("[prevue] 휠을 넣지 못했다 — 휠 스크롤을 끈다: $e")
                false
            }
        }
        override suspend fun touch(type: String, x: Int, y: Int) {
            val layoutlib = l().also { it.anchor() }
            stretch.still { layoutlib.touch(type, x, y) }
        }
        override fun type(text: String): TextEntry {
            val layoutlib = l().also { it.anchor() }
            val root = layoutlib.viewRoot() ?: return TypeResult.InputFailed(NO_ROOT, InputDelivery.NOT_SENT)
            return stretch.still { layoutlib.type(root, text) }
        }
        override fun tick(forceImage: Boolean, stepMs: Long?): Frame = stretch.still { l().frame(forceImage, ripples, stepMs) }
        override fun resize(next: PreviewSpec, widthDp: Int, heightDp: Int): Boolean = l().resize(next, widthDp, heightDp)

        override suspend fun renderAt(ms: Long, frameMs: Long): PendingRender {
            val layoutlib = l()
            val before = layoutlib.clockWarnings()
            layoutlib.step(ms, frameMs)
            val pending = renderLive(RenderTiming(0, 0, false), relayout = true)
            return if (pending.out.ok) pending.changed { it.copy(warnings = it.warnings + (before + layoutlib.clockWarnings()).distinct()) } else pending
        }

        override suspend fun close() {
            if (session != null && session === live) disposeLive()
        }
    }

    internal fun shownAdapter(): Any? = outputs.lastAdapter

    internal fun focusedView(): String? = (live ?: error(NOTHING_SHOWN)).focusedViewName()

    private suspend fun renderLive(timing: RenderTiming, relayout: Boolean = false): PendingRender =
        renderOn(live ?: error(NOTHING_SHOWN), timing, relayout)

    private suspend fun renderOn(session: LayoutlibSession, timing: RenderTiming, relayout: Boolean = false, tree: TreeOut = TreeOut.KEPT): PendingRender {
        if (lostThread != null) return lostOutput(session.preview)
        val startNs = monotonic.nowNs()
        val result: RenderResult = try {
            session.renderPlaced()
        } catch (e: TimeoutException) {
            return renderFailed(session, timing, startNs, FailureKind.TIMEOUT, phrase("render.timedOut", "sec" to renderTimeoutSec), timedOut = true)
        } catch (e: Exception) {
            return renderFailed(session, timing, startNs, FailureKind.EXCEPTION, phrase("render.exception", "why" to e), timedOut = false)
        }
        try {
            val drawnIn = timing.copy(renderMs = monotonic.elapsedMs(startNs))
            val trees = TreeIn(readTree(session, result, relayout), tree)
            val pending = session.withPlacedWarning(outputs.drawn(session.preview, result, session.logger, drawnIn, session.task.classLoader, trees))
            return if (!pending.out.ok && hung(session.preview)) lostOutput(session.preview) else pending
        } finally {
            result.dispose()
        }
    }

    private suspend fun renderFailed(
        session: LayoutlibSession, timing: RenderTiming, since: Long, kind: FailureKind, message: Phrase, timedOut: Boolean,
    ): PendingRender {
        if (hung(session.preview, timedOut)) return lostOutput(session.preview)
        if (session === live) disposeLive()
        return outputs.failed(session.preview, kind, message, timing.copy(renderMs = monotonic.elapsedMs(since)))
    }

    private fun readTree(session: LayoutlibSession, result: RenderResult, relayout: Boolean): TreeRead =
        if (relayout || LayoutlibBars.fitsContent(session.task, session.preview) || outputs.isNewAdapter(result)) session.readTree(result) else TreeRead.Kept

    private suspend fun hung(preview: PreviewSpec, timedOut: Boolean = false): Boolean = watch.hung(preview, timedOut).also { if (it) live = null }

    private fun lostOutput(preview: PreviewSpec) = outputs.failed(preview, FailureKind.TIMEOUT, lostWhy(), RenderTiming.failedBeforeRender(false))
    private fun lostWhy() = lostThread ?: phrase("render.nothingShown")
    private fun failedBefore(preview: PreviewSpec, why: Phrase) = outputs.failed(preview, FailureKind.EXCEPTION, why, RenderTiming.failedBeforeRender(true))

    fun invalidateResourceIds() = resourceIds.forget()

    fun disposeLive() {
        if (lostThread != null) { live = null; return }
        live?.let(::dispose)
        live = null
    }

    private fun dispose(session: LayoutlibSession) {
        try { disposal.dispose(session.task) } catch (e: Throwable) { System.err.println("[prevue] 세션 정리 실패: $e") }
        session.lease.releaseQuietly()
    }

    suspend fun close() {
        try { disposeLive() } finally {
            try { artifacts.close() } finally { if (lostThread == null) { loaders.buildChanged(); renderer.close() } }
        }
    }

    fun closeUnstarted() = try { artifacts.closeUnstarted() } finally { renderer.close() }

    private data class LoaderCount(val gen: Int, val tasks: Int)
    private companion object {
        const val NOTHING_SHOWN = "보여 주는 프리뷰가 없다"
        const val CLOSED = "라이브 세션이 닫혔다"
        const val NO_ROOT = "세션의 루트 뷰를 찾지 못했다"
    }
}
