package prevue.application.service

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import prevue.domain.model.PhraseException
import prevue.domain.model.ensure
import prevue.domain.model.phrase
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import prevue.domain.model.PreviewSpec
import prevue.common.runCatchingCancellable
import prevue.application.port.PreviewRepository
import prevue.application.port.SourceFileRepository
import prevue.domain.model.Board
import prevue.domain.model.CardResult
import prevue.domain.model.CloseResult
import prevue.domain.model.ReloadResult
import prevue.domain.model.SourceId
import prevue.domain.model.SourceFile
import prevue.domain.model.ShowResult
import prevue.domain.model.OpenResult
import prevue.domain.model.WaitResult
import prevue.domain.model.Tab
import prevue.domain.model.TabMove
import prevue.domain.model.TargetCandidates
import prevue.domain.model.Vacancy
import prevue.domain.model.VacantTab
import prevue.domain.model.WorkspaceEvent
import prevue.domain.policy.PreviewExpansion
import prevue.domain.policy.StaleReasons
import prevue.domain.policy.TabPolicy

@SingleIn(AppScope::class)
class Tabs @Inject internal constructor(
    private val ws: Workspace,
    private val engine: Engine,
    private val previews: PreviewRepository,
    private val live: LiveShot,
    private val boards: Boards,
    private val modules: StaleCallers,
    private val sources: SourceFileRepository,
    private val catalog: PreviewCatalog,
) {
    suspend fun openPreview(target: String, index: Int?, params: Map<String, String>, by: String, since: Long? = null): OpenResult = ws.exclusive { ed ->
        val link = deepLink(target, index)
        val source = link?.first ?: sources.find(target) ?: find(target)?.file?.id
            ?: throw PhraseException(phrase("tabs.noFile", "target" to target))
        switchTo(ed, sources.requireInProject(source), link?.second ?: Pick(index), params, by, since)
    }

    suspend fun openFile(source: SourceId, function: String?, by: String): OpenResult? = ws.exclusive { ed ->
        val key = source.location
        if (key == ws.now.activeTab && ws.now.board != null) {
            if (ws.now.interactive) boards.leave(ed, by)
            null
        } else switchTo(ed, source, Pick(function = function), emptyMap(), by, null)
    }

    private suspend fun switchTo(ed: WorkspaceEditor, source: SourceId, pick: Pick, params: Map<String, String>, by: String, since: Long?): OpenResult {
        val move = if (find(source.location) == null) TabMove.OPENED else TabMove.SWITCHED
        val shown = enter(ed, source, pick, params, by, since)
        val evicted = TabPolicy.evict(ws.now.tabs, ws.now.activeTab)?.also { drop(ed, it) }
        evicted?.let { ws.emit(WorkspaceEvent.TabEvicted(it)) }
        return when (shown) {
            is ShowResult -> shown.copy(tab = move, closedTab = evicted?.key)
            is OpenResult.Held -> shown.copy(tab = move, closedTab = evicted?.key)
        }
    }

    suspend fun closeTab(target: String, by: String): CloseResult = ws.exclusive { ed ->
        val source = if (sources.isPathTarget(target)) sources.find(target) else fqnTarget(target)?.first?.id
        val key = source?.location ?: target
        val tab = requireNotNull(find(key)) { "열린 탭이 아니다: $target" }
        val next = if (key == ws.now.activeTab) TabPolicy.next(ws.now.tabs, key) else null
        drop(ed, tab)
        next?.let { activateOrVacant(ed, it.file.id, by) }
        CloseResult(key, ws.now.activeTab, ws.now.tabViews())
    }

    suspend fun showPreview(by: String): ShowResult = ws.exclusive { ed ->
        live.show(ed, live.drawablePreview(), by)
    }

    suspend fun trackFiles(created: Collection<SourceId>, deleted: Collection<SourceId>, by: String = "watch"): Unit = ws.exclusive { ed ->
        val tab = ws.now.activeTabOrNull() ?: return@exclusive
        val id = tab.file.id
        when {
            id in deleted && tab.vacant != Vacancy.DELETED && sources.modifiedAt(id) == null -> markVacant(ed, tab, Vacancy.DELETED)
            id in created && tab.vacant == Vacancy.DELETED -> activateOrVacant(ed, id, by)
        }
    }

    suspend fun catchUp(by: String): ShowResult? = ws.exclusive { ed ->
        if (ws.now.current == null) null else live.catchUp(ed, by)
    }

    suspend fun catchUpIfFree(by: String): Boolean =
        !engine.busy && ws.exclusiveIfFree { ed -> if (ws.now.current != null) live.catchUp(ed, by) }

    internal fun find(key: String): Tab? = ws.now.tabs.firstOrNull { it.key == key }

    internal suspend fun activateOrVacant(ed: WorkspaceEditor, source: SourceId, by: String, since: Long? = null): OpenResult? =
        try { activate(ed, source, Pick(), emptyMap(), by, since) } catch (_: VacantTab) { null }

    internal class Pick(val index: Int? = null, private val fqn: String? = null, private val function: String? = null) {
        val interactive: Boolean get() = fqn != null

        fun within(specs: List<PreviewSpec>): Boolean = specs.any { it.fqn == fqn }

        fun of(specs: List<PreviewSpec>, file: String): Int? {
            if (function != null) return specs.indexOfFirst { it.functionName == function }.takeIf { it >= 0 }
            if (fqn == null) return index?.also { ensure(it in specs.indices) { noIndex(file, specs.size, it) } }
            val mine = specs.indices.filter { specs[it].fqn == fqn }
            val nth = index ?: 0
            ensure(nth in mine.indices) { noIndex(fqn, mine.size, nth) }
            return mine[nth]
        }

        private fun noIndex(file: String, count: Int, index: Int) = phrase("tabs.noIndex", "file" to file, "n" to count, "index" to index)
    }

    private suspend fun deepLink(target: String, index: Int?): Pair<SourceId, Pick>? {
        if (sources.isPathTarget(target)) return null
        val (file, fqn) = fqnTarget(target)
            ?: throw PhraseException(phrase(if (target.contains('.')) "tabs.fqnNoSource" else "tabs.notFqn", "target" to target))
        return file.id to Pick(index, fqn)
    }

    private suspend fun enter(ed: WorkspaceEditor, source: SourceId, pick: Pick, params: Map<String, String>, by: String, since: Long?): OpenResult {
        val key = source.location
        val board = ws.now.board?.takeIf { !it.needsGradleBuild && pick.interactive && key == ws.now.activeTab && params.isEmpty() }
        val specs = board?.cards?.map { it.spec }
        val index = specs?.takeIf(pick::within)?.let { pick.of(it, key) }
        return if (board != null && index != null) showFocus(ed, board, true, by, since, index) else activate(ed, source, pick, params, by, since)
    }

    private suspend fun activate(ed: WorkspaceEditor, source: SourceId, pick: Pick, params: Map<String, String>, by: String, since: Long?): OpenResult {
        val key = source.location
        val tab = find(key)
        val wasActive = key == ws.now.activeTab
        val before = (if (wasActive) ws.now.board else null) ?: tab?.board
        park(ed)
        if (tab != null) {
            val hidden = tab.board?.takeIf { !it.needsGradleBuild && !wasActive && !tab.stale && params.isEmpty() }
            vacateIfLost(ed, tab, restoring = hidden != null)
            if (hidden != null) return restore(ed, tab, hidden, pick, by, since)
        }
        val kept = if (params.isEmpty()) tab?.params.orEmpty() else params
        return open(ed, Opening(source, pick, before?.focusCard?.spec?.previewId, kept), by, since)
    }

    private fun vacateIfLost(ed: WorkspaceEditor, tab: Tab, restoring: Boolean) {
        val file = tab.file
        val why = if (restoring) Vacancy.DELETED.takeIf { sources.modifiedAt(file.id) == null } else vacancy(file)
        why?.let { vacate(ed, tab, it) }
    }

    private class Opening(val source: SourceId, val pick: Pick, val focusId: String?, val kept: Map<String, String>)

    private suspend fun open(ed: WorkspaceEditor, opening: Opening, by: String, since: Long?): OpenResult {
        engine.forgetShapes()
        val openedAt = ws.nowMs()
        ed.update { it.copy(openedAtMs = openedAt) }
        val compiled = compileBeforeOpen(ed, opening.source, by)
        if (compiled.missing) engine.closeSession()
        val (file, all) = locate(opening.source)
        val index = opening.pick.of(all, file.name) ?: all.indexOfFirst { it.previewId == opening.focusId }.coerceAtLeast(0)
        val board = Board.open(file, all.map { it.copy(params = it.params + opening.kept) }, index)
            .copy(needsGradleBuild = compiled.missing)
        val shown = board.focusCard.spec
        val tab = Tab(opening.source.location, board.file, opening.kept, null, seenAtMs = ws.nowMs())
        ed.update { state -> state.withTab(tab).copy(board = board, current = shown, renderModules = state.renderModules + file.module) }
        compiled.batch?.let { recordOpenCompile(ed, it, compiled.startedNs, shown, by) }
        if (board.needsGradleBuild) {
            ed.update {
                it.copy(work = null, lastShown = null, lastResult = null, lastResultRound = null, boardFill = null,
                    shownBy = "", shownAt = "", postures = null)
            }
            return OpenResult.Held(WaitResult.BoardDone(board, 0, ws.now.stale, interactive = false, asidesEnded = false))
        }
        return showFocus(ed, board, opening.pick.interactive, by, since)
    }

    private suspend fun showFocus(ed: WorkspaceEditor, board: Board, interactive: Boolean, by: String, since: Long?, index: Int = board.focus): ShowResult {
        if (interactive) ed.update { it.focusInteractive(index) }
        val quiet = interactive && board.cards[index].hasImage(board.gen)
        val shown = live.show(ed, board.cards[index].spec, by, LiveShot.Draw(since = since, attach = interactive, quiet = quiet))
        if (!interactive) boards.fill(by, shown.startedAtMs)
        return shown
    }

    private suspend fun restore(ed: WorkspaceEditor, tab: Tab, hidden: Board, pick: Pick, by: String, since: Long?): ShowResult {
        val lost = hidden.cards.mapNotNull { it.result as? CardResult.Drawn }.filter { engine.lost(it.shot.out) }
        val focus = pick.of(hidden.cards.map { it.spec }, hidden.file.name) ?: hidden.focus
        val at = ws.nowMs()
        val board = checkNotNull(ed.update { state ->
            val parked = checkNotNull(state.tabs.first { it.key == tab.key }.board).forgetLost(lost).focusOn(focus)
            state.withTab(tab.copy(board = null, stale = false, seenAtMs = at))
                .copy(board = parked, current = parked.focusCard.spec, openedAtMs = at)
        }.board)
        return showFocus(ed, board, pick.interactive, by, since)
    }

    private class OpenCompile(val missing: Boolean, val batch: StaleCallers.Batch? = null, val startedNs: Long = 0L)

    private suspend fun compileBeforeOpen(ed: WorkspaceEditor, source: SourceId, by: String): OpenCompile {
        if (sources.modifiedAt(source) == null) return OpenCompile(false)
        ws.seedsNoted()
        val classes by lazy { previewClasses(source) }
        val shared = modules.declaresExpectActual(source)
        val missing = shared && modules.missingGradleClass(source, classes)
        val due = missing || modules.dueOnOpen(source) { classes }
        if (shared && due) modules.holdDeclared(ed, listOf(source))
        if ((!due || shared) && !modules.newWaiting(listOf(source))) return OpenCompile(missing)
        val opening = if (shared) emptyList() else listOf(source)
        val warm = !missing && (source !in ws.now.newFiles || modules.drawnByGradle(source) { classes })
        val startedNs = ws.monotonic.nowNs()
        live.compiling(ed, listOf(sources.source(source)), by)
        val batch = coroutineScope {
            if (warm) launch { warmRenderer(source) }
            modules.compileWithNew(ed, opening)
        }
        if (batch.result.ok) engine.codeChanged()
        ed.markCompiled(batch.seen)
        return OpenCompile(missing, batch, startedNs)
    }

    private suspend fun warmRenderer(source: SourceId) {
        val preview = runCatchingCancellable { previews.inFile(source) }.getOrDefault(emptyList()).firstOrNull { it.methodParams.isEmpty() } ?: return
        try {
            val pending = engine.warmIfCold(preview.copy(previewId = preview.previewId + WARM_SUFFIX)) ?: return
            engine.discard(pending.written())
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { System.err.println("[prevue] 렌더러를 미리 데우지 못했다 — 첫 그림이 데우기를 맡는다: $e") }
    }

    private fun previewClasses(source: SourceId): List<String> =
        runCatchingCancellable { previews.inFile(source) }.getOrDefault(emptyList()).map { it.fqn.substringBeforeLast('.') }.distinct()

    private fun recordOpenCompile(ed: WorkspaceEditor, batch: StaleCallers.Batch, startedNs: Long, spec: PreviewSpec, by: String) {
        val result = batch.result
        if (result.ok) {
            ed.markHiddenTabsStale()
            modules.releaseHeld(ed, batch.files)
            batch.unresolved?.let { modules.recordUnresolved(ed, it, spec, by, ws.now.openedAtMs) }
            return
        }
        ed.markStale(StaleReasons.COMPILE, StaleReasons.compileFailed(ws.nowInstant(), batch.files.map { it.location }, result.messages, result.hint))
        val failed = ReloadResult.CompileFailed(
            spec, result, ws.now.stale, ws.monotonic.elapsedMs(startedNs), by, null, Lines.of(batch.files, sources::read), batch.read,
        )
        live.failed(ed, failed, recordLast = false)
    }

    private fun park(ed: WorkspaceEditor) {
        val at = ws.nowMs()
        ed.update { state ->
            val parked = state.tabs.map { tab ->
                if (tab.key == state.activeTab) tab.copy(board = state.board ?: tab.board.takeIf { tab.vacant != null }, seenAtMs = at) else tab
            }
            state.copy(tabs = parked).withoutInteractive()
        }
    }

    internal fun drop(ed: WorkspaceEditor, tab: Tab) {
        ed.update { state ->
            val mine = state.selectionTab == tab.key
            val left = state.copy(
                tabs = state.tabs.filter { it.key != tab.key },
                activeTab = state.activeTab.takeIf { it != tab.key },
                selection = state.selection.takeUnless { mine },
                selectionTab = state.selectionTab.takeUnless { mine },
            )
            if (state.activeTab == tab.key) left.withNothingShown() else left
        }
    }

    internal fun moduleOf(preview: PreviewSpec): String = preview.file?.let(sources::source)?.module ?: ws.graph.home

    internal suspend fun afterBuild(ed: WorkspaceEditor, board: Board): PreviewSpec? {
        val source = board.file.id
        val previewsNow = sources.modifiedAt(source)?.let { previews.inFile(source) }
        if (previewsNow.isNullOrEmpty()) {
            val reason = if (previewsNow == null) Vacancy.DELETED else Vacancy.NO_PREVIEWS
            ws.now.activeTabOrNull()?.let { markVacant(ed, it, reason) }
            return null
        }
        val classes = previewsNow.map { it.fqn.substringBeforeLast('.') }.distinct()
        if (modules.missingGradleClass(source, classes)) return null
        return rereadBoard(ed, board, previewsNow)?.focusCard?.spec
    }

    internal suspend fun reread(ed: WorkspaceEditor, spec: PreviewSpec): PreviewSpec {
        val board = ws.now.board ?: return spec
        return ws.now.sized(rereadBoard(ed, board)?.focusCard?.spec ?: spec)
    }

    private suspend fun rereadBoard(ed: WorkspaceEditor, board: Board, specs: List<PreviewSpec> = previews.inFile(board.file.id)): Board? {
        val kept = ws.now.activeTabOrNull()?.params.orEmpty()
        val found = PreviewExpansion.expand(specs, engine.instances(specs)::getValue)
            .map { it.copy(params = it.params + kept) }
        if (found.isEmpty() || found == board.cards.map { it.spec }) return board
        return ed.updateBoard(board.epoch) { it.reread(found) }
    }

    internal fun vacancy(file: SourceFile): Vacancy? = when {
        sources.modifiedAt(file.id) == null -> Vacancy.DELETED
        previews.inFile(file.id).isEmpty() -> Vacancy.NO_PREVIEWS
        else -> null
    }

    internal fun vacate(ed: WorkspaceEditor, tab: Tab, why: Vacancy): Nothing = throw VacantTab(markVacant(ed, tab, why))

    internal fun markVacant(ed: WorkspaceEditor, tab: Tab, why: Vacancy): Tab {
        val state = ws.now
        val kept = state.board?.takeIf { tab.key == state.activeTab } ?: tab.board
        val vacated = tab.copy(board = kept, stale = true, vacant = why, seenAtMs = ws.nowMs())
        ed.update { it.withTab(vacated).withNothingShown() }
        if (tab.vacant != why) ws.emit(WorkspaceEvent.TabVacated(vacated))
        return vacated
    }

    private suspend fun locate(id: SourceId): Pair<SourceFile, List<PreviewSpec>> {
        ensure(sources.modifiedAt(id) != null) { phrase("tabs.noFile", "target" to id.location) }
        val file = sources.source(id)
        val found = previews.inFile(id).let { PreviewExpansion.expand(it, engine.instances(it)::getValue) }
        ensure(found.isNotEmpty()) { phrase("tabs.noPreviewFn", "file" to file.name) }
        return file to found
    }

    private suspend fun fqnTarget(target: String): Pair<SourceFile, String>? {
        val fn = target.substringAfterLast('.')
        val scope = target.substringBeforeLast('.', "")
        val facade = scope.substringAfterLast('.')
        val named = sources.sourceFiles().asSequence()
            .filter { scope.isNotEmpty() && it.nameWithoutExtension.replaceFirstChar(Char::uppercase) + "Kt" == facade }
        val exact: suspend (SourceFile) -> Boolean = { file -> previews.inFile(file.id).any { it.fqn == target } }
        named.firstOrNull { exact(it) }?.let { return it to target }
        val listed = withFunction(fn)
        listed.firstOrNull { exact(it) }?.let { return it to target }
        val near = listed
            .flatMap { file -> previews.inFile(file.id).filter { it.functionName == fn && within(it.fqn, scope) }.map { file to it.fqn } }
            .distinctBy { it.second }
        if (near.size > 1) {
            val fqns = near.map { it.second }
            throw TargetCandidates(fqns, phrase("tabs.fqnMany", "target" to target, "candidates" to fqns.joinToString(", ")))
        }
        return near.singleOrNull()
    }

    private suspend fun withFunction(fn: String): List<SourceFile> =
        catalog.list()?.filter { fn in it.functions }?.map { it.file }
            ?: sources.sourceFiles().filter { sources.read(it.id)?.contains("fun $fn") == true }

    private fun within(fqn: String, scope: String): Boolean {
        if (scope.isEmpty()) return true
        val owner = fqn.substringBeforeLast('.')
        val pkg = owner.substringBeforeLast('.', "")
        return pkg == scope || pkg.endsWith(".$scope") || owner.endsWith(".$scope")
    }
}


private const val WARM_SUFFIX = "-warm"
