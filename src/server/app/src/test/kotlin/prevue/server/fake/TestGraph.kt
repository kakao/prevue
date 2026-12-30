package prevue.server.fake

import prevue.common.Clock
import prevue.infrastructure.bindings.SystemClocks
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.DependencyGraph
import dev.zacsweers.metro.Includes
import dev.zacsweers.metro.Named
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.SingleIn
import dev.zacsweers.metro.createGraphFactory
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.StateFlow
import prevue.application.service.Workspace
import prevue.infrastructure.controller.browser.BrowserEndpoint
import prevue.infrastructure.controller.browser.BrowserGallery
import prevue.infrastructure.controller.browser.BrowserInput
import prevue.infrastructure.controller.browser.BrowserPointing
import prevue.infrastructure.controller.browser.BrowserPresenter
import prevue.infrastructure.controller.browser.BrowserTabs
import prevue.infrastructure.bindings.EntryHooks
import prevue.infrastructure.bindings.EntryPoints
import prevue.infrastructure.bindings.PrevueCheckout
import prevue.infrastructure.bindings.TargetRepo
import prevue.server.HotSwapRunner
import prevue.watcher.WatchClient
import prevue.watcher.FileWatcher
import prevue.watcher.BuildTargets
import prevue.infrastructure.controller.http.HttpEndpoint
import prevue.infrastructure.bindings.CompileBindings
import prevue.infrastructure.bindings.PortBindings
import prevue.infrastructure.bindings.RenderBindings
import prevue.infrastructure.bindings.SourceBindings
import prevue.infrastructure.bindings.TargetBindings
import prevue.infrastructure.process.ProcessMemory
import prevue.infrastructure.source.ProjectFiles
import prevue.server.ServerBindings
import prevue.server.StartServer
import prevue.application.service.Boards
import prevue.application.service.CardWrites
import prevue.application.service.ExternalBuilds
import prevue.domain.model.ModuleGraph
import prevue.application.service.HotReload
import prevue.application.service.ResourcePatches
import prevue.application.service.Watchers
import prevue.application.service.PreviewCatalog
import prevue.application.service.RenderWait
import prevue.application.service.WorkspaceStatus
import prevue.application.service.Tabs
import prevue.domain.model.LiveFrame
import prevue.domain.model.FrameReport
import prevue.application.service.SettledShot
import prevue.application.port.Compiler
import prevue.application.port.EngineLog
import prevue.application.port.LiveSessionFactory
import prevue.application.port.MemoryMeter
import prevue.common.MonotonicClock
import prevue.application.port.PreviewRenderer
import prevue.application.port.RendererMeter
import prevue.application.port.GalleryShots
import prevue.infrastructure.store.FileGalleryShots
import prevue.application.port.PreviewRepository
import prevue.application.port.ResourceValues
import prevue.application.port.SourceFileRepository
import prevue.application.service.Engine
import prevue.application.service.LivePreview
import prevue.application.service.QuietFill
import prevue.common.PrevueDispatchers

@DependencyGraph(
    AppScope::class,
    excludes = [TargetBindings::class, CompileBindings::class, RenderBindings::class, SourceBindings::class, PortBindings::class,
        ProcessMemory::class, ServerBindings::class],
)
internal interface TestGraph {
    val workspace: Workspace
    val sourceFiles: SourceFileRepository
    val engine: Engine
    val startServer: StartServer
    val live: LivePreview

    val hotReload: HotReload
    val resourcePatches: ResourcePatches
    val externalBuilds: ExternalBuilds
    val watchers: Watchers
    val boards: Boards
    val cardWrites: CardWrites
    val quietFill: QuietFill
    val status: WorkspaceStatus
    val renderWait: RenderWait
    val catalog: PreviewCatalog
    val tabs: Tabs
    val firstShow: prevue.infrastructure.controller.agent.FirstShow

    val entryPoints: EntryPoints
    val presenter: BrowserPresenter
    val browserInput: BrowserInput
    val browserTabs: BrowserTabs
    val browserGallery: BrowserGallery
    val galleryShots: GalleryShots
    val browserPointing: BrowserPointing
    val browserEndpoint: BrowserEndpoint
    val hotSwap: HotSwapRunner
    val endpoints: Set<HttpEndpoint>

    @Provides fun moduleGraph(workspace: Workspace): ModuleGraph = workspace.graph

    @DependencyGraph.Factory
    fun interface Factory {
        @Suppress("LongParameterList")
        fun create(
            @Includes ports: TestPorts,
            @Provides workspace: Workspace,
            @Provides scope: CoroutineScope,
            @Provides hooks: EntryHooks,
            @Provides checkout: PrevueCheckout,
            @Provides target: TargetRepo,
            @Provides clock: Clock,
            @Provides monotonic: MonotonicClock,
            @Provides @Named(QuietFill.QUIET) quietMs: Long,
        ): TestGraph
    }
}

@BindingContainer
internal class TestPorts(
    private val renderer: PreviewRenderer,
    private val sessions: LiveSessionFactory,
    private val rendererMeter: RendererMeter,
    private val compiler: Compiler,
    private val previews: PreviewRepository,
    private val repoRoot: File,
    private val dispatchers: PrevueDispatchers,
    private val resources: ResourceValues? = null,
    private val client: WatchClient? = null,
    private val memory: MemoryMeter = MemoryMeter { null },
) {
    @Provides fun renderer(): PreviewRenderer = renderer
    @Provides fun sessions(): LiveSessionFactory = sessions
    @Provides fun rendererMeter(): RendererMeter = rendererMeter
    @Provides fun compiler(): Compiler = compiler
    @Provides fun previews(): PreviewRepository = previews
    @Provides @SingleIn(AppScope::class)
    fun sourceFiles(graph: ModuleGraph, dispatchers: PrevueDispatchers, scope: CoroutineScope, workspace: Workspace): SourceFileRepository =
        ProjectFiles(repoRoot, graph, dispatchers, scope, workspace.watchRoots)
    @Provides fun resources(): ResourceValues? = resources
    @Provides fun client(): WatchClient? = client
    @Provides fun memory(): MemoryMeter = memory
    @Provides fun dispatchers(): PrevueDispatchers = dispatchers
    @Provides fun engineLog(): EngineLog = EngineLog { System.err.println("[prevue] $it") }
    @Provides @SingleIn(AppScope::class)
    fun galleryShots(dispatchers: PrevueDispatchers, clock: Clock): GalleryShots =
        FileGalleryShots(File(repoRoot, "build/prevue-gallery"), dispatchers, clock = clock)
}

@Suppress("LongParameterList")
internal fun testGraph(
    ports: TestPorts, workspace: Workspace, scope: CoroutineScope, checkout: PrevueCheckout, target: TargetRepo,
    hooks: EntryHooks = EntryHooks(0, prevue.infrastructure.controller.http.RequestAccess { ex, _ -> ex }), quietMs: Long = QuietFill.QUIET_MS,
    clock: Clock = SystemClocks.wall, monotonic: MonotonicClock = SystemClocks.monotonic,
): TestGraph =
    createGraphFactory<TestGraph.Factory>().create(ports, workspace, scope, hooks, checkout, target, clock, monotonic, quietMs).also { it.startServer() }

internal val TestGraph.screen: StateFlow<LiveFrame?> get() = live.screen
internal val TestGraph.frames: StateFlow<FrameReport> get() = live.frames
internal val TestGraph.watching: StateFlow<Boolean> get() = live.watching
internal suspend fun TestGraph.watchScreen(on: Boolean) = live.watch(on)
internal suspend fun TestGraph.awaitSettled(): SettledShot = engine.settledLatest()

internal fun testWatcher(roots: List<File>): WatchClient =
    FileWatcher(roots, emptyList(), BuildTargets(), realDispatchers.io, SystemClocks.monotonic::nowNs, SystemClocks.wall::nowMs, SystemClocks.wall::nowInstant)
