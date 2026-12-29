package prevue.application.service

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withTimeoutOrNull
import prevue.application.domain.model.BoardView
import prevue.application.domain.model.EngineStats
import prevue.application.domain.model.FileMatch
import prevue.application.domain.model.ModuleInfo
import prevue.application.domain.model.PreviewFile
import prevue.application.domain.model.ComposablePreviews
import prevue.application.domain.model.PreviewIndex
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.Selection
import prevue.application.domain.model.SourceIndex
import prevue.application.domain.model.Tab
import prevue.application.domain.model.VacantTab
import prevue.application.domain.model.WaitResult
import prevue.application.domain.model.WorkspaceEvent
import prevue.application.domain.model.WorkspaceState
import prevue.application.domain.rule.AwaitPolicy
import prevue.application.domain.rule.SessionResize
import prevue.application.domain.rule.StaleReasons
import prevue.application.domain.rule.buildPending
import prevue.application.port.Compiler
import prevue.application.port.MemoryMeter
import prevue.application.port.PreviewRenderer
import prevue.application.port.PreviewRepository
import prevue.application.port.SourceFileRepository
import prevue.application.domain.model.SourceId
import prevue.application.domain.model.SourceFile
import prevue.application.domain.model.ResourceId
import prevue.application.port.WatchMeter
import prevue.application.domain.model.WatchedId
import prevue.application.domain.model.Status as StatusView

@SingleIn(AppScope::class)
class Status @Inject internal constructor(
    private val ws: Workspace,
    private val engine: PreviewRenderer,
    private val compiler: Compiler,
    private val memory: MemoryMeter,
    private val watch: WatchMeter,
    private val sourceFiles: SourceFileRepository,
    private val previews: PreviewRepository,
    private val catalog: PreviewCatalog,
) {
    fun read(): StatusView {
        val rt = Runtime.getRuntime()
        val s = ws.now
        return StatusView(
            module = shownModule(s),
            preview = s.current, shownBy = s.shownBy, shownAt = s.shownAt,
            board = s.board?.view(), interactive = s.interactive, reloadPending = ws.reloadPending,
            selection = s.selection, tabs = s.tabViews(), renderModules = s.renderModules.toList(), stale = s.stale, last = s.lastResult,
            engine = EngineStats(
                compilerWarm = compiler.warm, bootstrapMs = engine.bootstrapMs,
                loaderGen = engine.loaderGen, tasksOnLoader = engine.tasksOnLoader,
                overlay = compiler.overlayLocation, out = engine.outputLocation,
                outBytes = engine.outBytes, outMaxBytes = engine.outMaxBytes, touchModeError = engine.touchModeError,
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

    fun selection(): Selection? = ws.now.selection

    fun activeTab(): Tab? = ws.now.activeTabOrNull()

    fun interactive(): Boolean = ws.now.interactive

    fun module(): ModuleInfo = shownModule(ws.now)

    fun lastRenderNs(): Long = ws.now.lastRenderNs

    fun projectSource(path: String): SourceId = sourceFiles.requireInProject(sourceFiles.identify(path))

    fun findSource(path: String): SourceFile? = sourceFiles.find(path)?.let(sourceFiles::source)

    fun observe(): Flow<WorkspaceEvent> = ws.events

    fun observeChanges(): Flow<Unit> = ws.state.map { }

    fun listPreviews(file: SourceId): List<PreviewSpec> = previews.inFile(file)

    fun readPreviewFiles(): List<PreviewFile>? = catalog.list()

    fun readPreviewIndex(): PreviewIndex? = catalog.index()

    fun findPreviews(composable: String): ComposablePreviews? = catalog.previewsOf(composable)

    fun readSourceIndex(): SourceIndex? = sourceFiles.index()

    fun resolveFile(fileName: String): FileMatch = sourceFiles.resolve(fileName)

    suspend fun awaitRender(files: List<String>, timeoutMs: Long): WaitResult {
        val t0 = ws.nowMs()
        val started = ws.monotonic.nowNs()
        val want = targets(files)
        val wantedSources = want.mapTo(mutableSetOf()) { it.first.id }
        val mtimes = want.associate { (file, resource) ->
            val key: WatchedId = resource ?: file.id
            key to (sourceFiles.modifiedAt(file.id) ?: 0L)
        }
        fun waited() = ws.monotonic.elapsedMs(started)
        fun left() = timeoutMs - waited()
        fun compiled(s: WorkspaceState) = mtimes.all { (p, m) -> AwaitPolicy.compiled(m, s.compiledMtime[p], s.openedAtMs, t0) }

        if (withTimeoutOrNull(left().coerceAtLeast(0)) { ws.state.first(::compiled) } == null)
            return timedOut(timeoutMs, waited(), "컴파일이 이 저장을 읽지 않았다 — 저장이 감시에 안 잡혔으면 reload 한다", includeBoard = false)
        return settled(wantedSources, timeoutMs, started)
    }

    suspend fun awaitBoard(timeoutMs: Long): WaitResult =
        settled(setOfNotNull(ws.now.board?.file?.id), timeoutMs, ws.monotonic.nowNs())

    private suspend fun settled(want: Set<SourceId>, timeoutMs: Long, startedNs: Long): WaitResult {
        fun waited() = ws.monotonic.elapsedMs(startedNs)
        failedOrVacant(want, waited())?.let { return it }
        val s = withTimeoutOrNull((timeoutMs - waited()).coerceAtLeast(0)) { ws.state.first {
            when (failure(it, want)) {
                AwaitPolicy.Failure.NONE -> answered(it)
                AwaitPolicy.Failure.STANDS -> true
                AwaitPolicy.Failure.SUPERSEDED -> false
            }
        } }
            ?: return ws.now.let { if (fillsAside(it, want)) drawn(it, waited()) else timedOut(timeoutMs, waited(), "보드를 다 그리지 못했다") }
        failedOrVacant(want, waited())?.let { return it }
        return drawn(s, waited())
    }

    private fun shownModule(s: WorkspaceState): ModuleInfo {
        val file = s.board?.file ?: s.current?.file?.let(sourceFiles::source) ?: return ws.module
        val m = file.module
        val owner = if (m == ws.module.module) ws.module else ws.module.copy(module = m, kotlinModule = ws.graph.node(m)?.kotlinModule ?: "")
        return owner.copy(sourceSet = file.sourceSet)
    }

    private fun failure(s: WorkspaceState, want: Set<SourceId>): AwaitPolicy.Failure {
        val failed = s.lastCompileFailure?.takeIf { AwaitPolicy.failureApplies(it.sources, want, s.lastCompileFailureAtMs, s.openedAtMs) }
        return failed?.let { AwaitPolicy.failure(it.read, sourceFiles::modifiedAt) } ?: AwaitPolicy.Failure.NONE
    }

    private fun answered(s: WorkspaceState) = !s.buildPending && s.board.let { b ->
        b == null || AwaitPolicy.boardAnswered(b.cards.all { it.fresh(b.gen) }, s.asidesEnded())
    }

    private fun fillsAside(state: WorkspaceState, want: Set<SourceId>) =
        state.board != null && state.interactive && !state.buildPending && failure(state, want) == AwaitPolicy.Failure.NONE

    private fun timedOut(timeoutMs: Long, waited: Long, why: String, includeBoard: Boolean = true): WaitResult.TimedOut = ws.now.let { s ->
        val message = if (s.buildPending)
            "${timeoutMs}ms 동안 빌드 산출물 갱신을 기다렸다 — 빌드가 끝났는지 확인하고 wait를 다시 호출한다. 계속되면 stale.build의 message · remedy를 확인한다"
        else "${timeoutMs}ms 안에 $why"
        WaitResult.TimedOut(message, waited, s.stale, s.board?.view()?.takeIf { includeBoard || s.buildPending })
    }

    private fun targets(files: List<String>): List<Pair<SourceFile, ResourceId?>> {
        val ids = files.map { path ->
            val resource = sourceFiles.resource(path)
            if (resource == null) sourceFiles.identify(path) to null else SourceId(resource.id.location) to resource.id
        }.ifEmpty {
            val s = ws.now
            listOfNotNull(s.board?.file?.id ?: s.current?.file ?: s.activeTabOrNull()?.file?.id).map { it to null }
        }
        val want = ids.map { (source, resource) -> sourceFiles.source(source) to resource }
        require(want.isNotEmpty()) { "기다릴 파일이 없다 — 파일 경로로 show 한다" }
        want.firstOrNull { sourceFiles.modifiedAt(it.first.id) == null }?.let { throw IllegalArgumentException("파일이 없다: ${it.first.id.location}") }
        require(ws.watchRoots.isNotEmpty()) { "파일 감시가 꺼져 있다(--no-watch) — reload 로 다시 그린다" }
        val outside = want.filterNot { it.first.watched }
        require(outside.isEmpty()) {
            "이 서버가 감시하지 않는 파일이다 — 이 서버가 그리는 모듈 밖이다(show의 target에 그 파일의 절대 경로를 주면 그 앱의 서버를 찾거나 새로 띄운다): " +
                outside.joinToString { it.first.name }
        }
        return want
    }

    private fun failedOrVacant(want: Set<SourceId>, waited: Long): WaitResult? {
        val s = ws.now
        s.lastCompileFailure?.takeIf { failure(s, want) == AwaitPolicy.Failure.STANDS }
            ?.let { return WaitResult.CompileFailed(it, waited, s.stale) }
        s.activeTabOrNull()?.takeIf { it.vacant != null && s.board == null && it.file.id in want }?.let { t ->
            s.stale[StaleReasons.COMPILE]?.let { error("${it.what.text} — ${it.message?.text.orEmpty()}") }
            throw VacantTab(t)
        }
        return null
    }

    private fun drawn(s: WorkspaceState, waited: Long): WaitResult {
        val b = s.board ?: return WaitResult.Single(s.lastResult, waited)
        val gen = b.gen
        return WaitResult.BoardDone(b.file, gen, b.cards.all { it.fresh(gen) }, waited, s.stale, b.cards.mapIndexed { i, c -> c.view(i, gen) },
            interactiveCard = b.focus.takeIf { s.interactive }, asidesEnded = s.asidesEnded())
    }
}
