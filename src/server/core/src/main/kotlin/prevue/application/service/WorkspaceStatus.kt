package prevue.application.service

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import prevue.application.port.Compiler
import prevue.application.port.MemoryMeter
import prevue.application.port.RendererMeter
import prevue.application.port.SourceFileRepository
import prevue.application.port.WatchMeter
import prevue.domain.model.BoardView
import prevue.domain.model.EngineStats
import prevue.domain.model.ModuleInfo
import prevue.domain.model.Selection
import prevue.domain.model.Status
import prevue.domain.model.Tab
import prevue.domain.model.WorkspaceEvent
import prevue.domain.model.WorkspaceState
import prevue.domain.policy.SessionResize
import prevue.domain.model.RenderGoal
import prevue.domain.model.RenderAnswer
import prevue.domain.model.RenderAssessment
import prevue.domain.model.StaleReason
import prevue.domain.policy.RenderPolicy

@SingleIn(AppScope::class)
class WorkspaceStatus @Inject internal constructor(
    private val ws: Workspace,
    private val renderer: RendererMeter,
    private val compiler: Compiler,
    private val memory: MemoryMeter,
    private val watch: WatchMeter,
    private val sourceFiles: SourceFileRepository,
) {
    fun read(): Status {
        val rt = Runtime.getRuntime()
        val s = ws.now
        return Status(
            module = shownModule(s),
            preview = s.current, shownBy = s.shownBy, shownAt = s.shownAt,
            board = s.board?.view(), interactive = s.interactive, reloadPending = ws.reloadPending,
            selection = s.selection, tabs = s.tabViews(), renderModules = s.renderModules.toList(), stale = s.stale, last = s.lastResult,
            lastPrevious = s.lastResultRound != null && s.lastResultRound != s.board?.round,
            engine = EngineStats(
                compilerWarm = compiler.warm, bootstrapMs = renderer.bootstrapMs,
                loaderGen = renderer.loaderGen, tasksOnLoader = renderer.tasksOnLoader,
                overlay = compiler.overlayLocation, out = renderer.outputLocation,
                outBytes = renderer.outBytes, outMaxBytes = renderer.outMaxBytes, touchModeError = renderer.touchModeError,
                heapUsedMb = (rt.totalMemory() - rt.freeMemory()) / 1024 / 1024, heapMaxMb = rt.maxMemory() / 1024 / 1024,
                rssMb = memory.rssMb(),
            ),
            watch = watch.stats(),
            lastRenderMs = s.lastRenderMs,
            focusAttachedAt = s.focusAttachedAt,
            work = s.work, lastShown = s.lastShown, boardFill = s.boardFill, size = s.shownSize(), systemUi = s.shownSystemUi(),
            deviceInsets = s.shownDeviceInsets(),
            postures = s.livePostures()?.drawn(s.shownTarget()?.second).orEmpty(),
            kmp = ws.graph.kmp,
            inPlace = s.interactive && s.current?.let { SessionResize.inPlace(it) && s.reopensToResize != it.previewId } == true,
        )
    }

    fun board(): BoardView? = ws.now.board?.view()

    fun boardSnapshot(): BoardSnapshot? {
        val state = ws.now
        return state.board?.let { BoardSnapshot(it.view(), state.stale) }
    }

    fun selection(): Selection? = ws.now.selection

    fun activeTab(): Tab? = ws.now.activeTabOrNull()

    fun module(): ModuleInfo = shownModule(ws.now)

    fun lastRenderNs(): Long = ws.now.lastRenderNs

    fun observe(): Flow<WorkspaceEvent> = ws.events

    fun observeChanges(): Flow<Unit> = ws.state.map { }

    private fun shownModule(s: WorkspaceState): ModuleInfo {
        val file = s.board?.file ?: s.current?.file?.let(sourceFiles::source) ?: return ws.module
        val m = file.module
        val owner = if (m == ws.module.module) ws.module else ws.module.copy(module = m, kotlinModule = ws.graph.node(m)?.kotlinModule ?: "")
        return owner.copy(sourceSet = file.sourceSet)
    }

    class BoardSnapshot(val board: BoardView, stale: Map<String, StaleReason>) {
        val assessment: RenderAssessment = RenderPolicy.board(board.cards, stale)

        fun cardOk(index: Int): Boolean =
            RenderPolicy.achieved(RenderGoal.LATEST_IMAGE, actionSucceeded = true, state = assessment.cards.getValue(index))
    }

    companion object {
        fun Status.lastAnswer(): RenderAnswer = RenderPolicy.latest(RenderPolicy.last(this))
    }
}
