package prevue.application.service

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import prevue.application.domain.model.SourceId
import prevue.application.domain.model.ResourceFile
import prevue.application.domain.model.ResourceId
import prevue.application.domain.model.WatchedId
import prevue.application.domain.model.CardResult
import prevue.application.domain.model.Phrase
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.ReloadResult
import prevue.application.domain.model.SaveTiming
import prevue.application.domain.rule.StaleReasons
import prevue.application.domain.model.CompileResult
import prevue.application.domain.model.SourceChange

@SingleIn(AppScope::class)
@Inject
class HotReload(
    private val ws: Workspace,
    private val engine: Engine,
    private val modules: StaleCallers,
    private val literals: LiteralPatches,
    private val resources: ResourcePatches,
    private val live: LiveShot,
    private val boards: Boards,
    private val tabs: Tabs,
) {
    private data class Save(
        val ed: WorkspaceEditor, val t: Long, val by: String, val change: SourceChange?, val valuesSeen: Map<WatchedId, Long>,
        val since: Long, val texts: Map<SourceId, String?> = emptyMap(), val valuesLines: Int? = null,
    ) {
        val timing = change?.let { SaveTiming(detectMs = it.firedMs - it.mtimeMs, waitMs = (t - it.firedNs) / 1_000_000) }
    }

    suspend fun applySave(paths: List<String>, by: String, change: SourceChange? = null): ReloadResult {
        val found = paths.map { it to resources.resource(it) }
        val code = found.filter { it.second == null }.map { modules.sourceId(it.first) }.distinct()
        return save(code, found.mapNotNull { it.second }.distinctBy { it.id }, by, change)
    }

    suspend fun applyWatchedSources(change: SourceChange): ReloadResult =
        save(change.files.map { it.id }, emptyList(), "watch", change)

    suspend fun applyWatchedResources(change: SourceChange): ReloadResult {
        val events = change.files + change.created + change.deleted
        val found = events.map { it.id to resources.resource(it.path, ResourceId(it.id.location)) }
        val code = found.filter { it.second == null }.map { it.first }.distinct()
        return save(code, found.mapNotNull { it.second }.distinctBy { it.id }, "watch", change)
    }

    private suspend fun save(code: List<SourceId>, values: List<ResourceFile>, by: String, change: SourceChange?): ReloadResult = ws.saving { ed ->
        val t = ws.monotonic.nowNs()
        val valuesSeen = resources.seen(values)
        val r = if (values.isEmpty()) null else resources.apply(values)
        r?.stale?.let { markResourcesStale(ed, values, it) }
        val shown = ws.now
        val p = (shown.board?.focusCard?.spec ?: shown.current)?.let(shown::sized)
            ?: return@saving revive(ed, code, valuesSeen, by, change) ?: nothingShown(ed, valuesSeen)
        val save = Save(ed, t, by, change, valuesSeen, change?.mtimeMs ?: ws.nowMs(), valuesLines = r?.lines)
        if (r != null && code.isEmpty()) return@saving applyValues(p, r, values, save)
        val files = code.ifEmpty { listOfNotNull(ws.now.current?.file) }
        require(files.isNotEmpty()) { "files가 없고 현재 프리뷰에 파일도 없다" }
        val seenNow = modules.seen(files)
        val texts = literals.read(files)
        val coded = save.copy(since = change?.mtimeMs ?: ws.nowMs(), texts = texts)
        val patched = if (change == null) null else applyLiterals(p, files, texts, seenNow, r?.compile != null, coded)
        patched ?: compileOrHold(p, files, r?.compile, coded)
    }

    private suspend fun compileOrHold(p: PreviewSpec, files: List<SourceId>, values: CompileResult?, save: Save): ReloadResult {
        val code = modules.holdExpectActual(save.ed, files, save.texts)
        if (code.isNotEmpty()) return compileAndRender(p, code, save.texts, save)
        if (values != null) return render(p, values, emptyList(), save.valuesSeen, save, repair = false)
        save.ed.markCompiled(save.valuesSeen)
        val paths = files.map { it.location }
        return ReloadResult.NeedsGradleBuild(paths, StaleReasons.expectActual(ws.nowInstant(), paths).what, ws.now.stale)
    }

    private fun nothingShown(ed: WorkspaceEditor, valuesSeen: Map<WatchedId, Long>): ReloadResult {
        ed.markCompiled(valuesSeen)
        return ReloadResult.NothingShown
    }

    private suspend fun applyValues(p: PreviewSpec, r: ResourcePatches.Outcome, values: List<ResourceFile>, save: Save): ReloadResult {
        if (r.compile == null) {
            if (r.stale != null) {
                save.ed.markCompiled(save.valuesSeen)
                return ReloadResult.ResourcesStale(values.map { it.path }, r.stale, ws.now.stale)
            }
            if (save.change != null && !failing()) {
                save.ed.markCompiled(save.valuesSeen)
                return ReloadResult.Unchanged(values.map { it.path })
            }
        }
        return render(p, r.compile, emptyList(), save.valuesSeen, save, repair = false)
    }

    private suspend fun applyLiterals(
        p: PreviewSpec, files: List<SourceId>, texts: Map<SourceId, String?>, seenNow: Map<WatchedId, Long>, valuesPatched: Boolean, save: Save,
    ): ReloadResult? = when (val o = literals.tryApply(texts, patch = !ws.now.interactive, same = !failing() && !valuesPatched)) {
        LiteralPatches.Outcome.Same -> {
            save.ed.markCompiled(seenNow + save.valuesSeen)
            ReloadResult.Unchanged(files.map { it.location })
        }
        is LiteralPatches.Outcome.Patched -> render(p, o.compile, files, seenNow + save.valuesSeen, save, repair = false)
        is LiteralPatches.Outcome.Compile -> {
            if (!o.routine) println("[prevue] 리터럴 빠른 경로 아님(${modules.sourcesOf(files).joinToString { it.name }}): ${o.why}")
            null
        }
    }

    private suspend fun compileAndRender(p: PreviewSpec, files: List<SourceId>, texts: Map<SourceId, String?>, save: Save): ReloadResult {
        val ed = save.ed
        live.compiling(ed, modules.sourcesOf(files), save.by)
        val batch = modules.compileWithNew(ed, files, texts)
        val seen = batch.seen + save.valuesSeen
        if (!batch.result.ok) return compileFailed(p, batch, seen, save)
        ed.update { it.copy(stale = it.stale - StaleReasons.COMPILE, lastCompileFailure = null) }
        modules.releaseHeld(ed, batch.files)
        engine.codeChanged()
        if (vacateIfPreviewLost(ed, files, seen)) return ReloadResult.NothingShown
        val reread = tabs.reread(ed, p)
        return render(reread, batch.result, batch.files, seen, save, repair = true)
    }

    private fun linesOf(files: List<SourceId>, save: Save): Int? = Lines.of(files) { save.texts[it] ?: modules.text(it) }

    private fun compileFailed(p: PreviewSpec, batch: StaleCallers.Batch, seen: Map<WatchedId, Long>, save: Save): ReloadResult {
        val c = batch.result
        save.ed.markStale(StaleReasons.COMPILE, StaleReasons.compileFailed(ws.nowInstant(), batch.files.map { it.location }, c.messages, c.hint))
        val ms = ws.monotonic.elapsedMs(save.t)
        val failed = ReloadResult.CompileFailed(p, c, ws.now.stale, ms, save.by, save.timing, linesOf(batch.files, save), c.sourceIds.toSet())
        live.failed(save.ed, failed, recordLast = true)
        save.ed.markCompiled(seen)
        return failed
    }

    private fun vacateIfPreviewLost(ed: WorkspaceEditor, files: List<SourceId>, seen: Map<WatchedId, Long>): Boolean {
        val tab = ws.now.activeTabOrNull() ?: return false
        val why = tab.file.takeIf { it.id in files }
            ?.let(tabs::vacancy) ?: return false
        ed.markHiddenTabsStale()
        tabs.markVacant(ed, tab, why)
        ed.markCompiled(seen)
        return true
    }

    private suspend fun revive(ed: WorkspaceEditor, code: List<SourceId>, valuesSeen: Map<WatchedId, Long>, by: String, change: SourceChange?): ReloadResult? {
        val tab = ws.now.activeTabOrNull()?.takeIf { it.vacant != null } ?: return null
        val files = modules.holdExpectActual(ed, modules.present(code.ifEmpty { listOf(tab.file.id) }))
        if (files.isNotEmpty()) {
            live.compiling(ed, modules.sourcesOf(files), by)
            val batch = modules.compileWithNew(ed, files)
            if (!batch.result.ok) {
                val why = StaleReasons.compileFailed(ws.nowInstant(), batch.files.map { it.location }, batch.result.messages, batch.result.hint)
                ed.update { it.copy(stale = it.stale + (StaleReasons.COMPILE to why), lastCompileFailure = null) }
                ed.markCompiled(batch.seen + valuesSeen)
                return ReloadResult.NothingShown
            }
            ed.markStale(StaleReasons.COMPILE, null)
            modules.releaseHeld(ed, batch.files)
            ed.markCompiled(batch.seen + valuesSeen)
            engine.codeChanged()
            ed.markHiddenTabsStale()
        } else ed.markCompiled(valuesSeen)
        val f = tab.file
        if (tabs.vacancy(f) != null) return ReloadResult.NothingShown
        val shown = tabs.activateOrVacant(ed, tab.key, by, change?.mtimeMs ?: ws.nowMs())
        return shown?.let(ReloadResult::Rendered) ?: ReloadResult.NothingShown
    }

    private suspend fun render(
        p: PreviewSpec, c: CompileResult?, files: List<SourceId>, seen: Map<WatchedId, Long>, save: Save, repair: Boolean,
    ): ReloadResult {
        val ed = save.ed
        ed.updateBoard { it.advance() }
        ed.markHiddenTabsStale()
        ed.markCompiled(seen)
        val draw = LiveShot.SaveDraw(c, save.t, { out -> if (repair) modules.repair(ed, out, p, files) else out }) {
            it.copy(
                timing = save.timing, saveToScreenMs = save.change?.let { ch -> ws.nowMs() - ch.mtimeMs },
                lines = c?.let { linesOf(it.sourceIds, save) ?: save.valuesLines },
            )
        }
        val r = live.show(ed, p, save.by, LiveShot.Draw(since = save.since), draw)
        boards.fill(save.by, save.since)
        return ReloadResult.Rendered(r)
    }

    private fun markResourcesStale(ed: WorkspaceEditor, files: List<ResourceFile>, why: Phrase) {
        val next = StaleReasons.resources(ws.nowInstant(), files.map { it.path }, ws.now.current?.file, why)
        val prev = ws.now.stale[StaleReasons.RESOURCES]
        ed.markStale(StaleReasons.RESOURCES, prev?.let { next.copy(files = (it.files + next.files).distinct(), since = it.since) } ?: next)
    }

    private fun failing(): Boolean = ws.now.let { s -> s.lastResult?.ok == false || s.board?.cards.orEmpty().any { c ->
        when (val r = c.result) { is CardResult.Drawn -> !r.shot.ok; is CardResult.WriteFailed -> true; else -> false }
    } }
}
