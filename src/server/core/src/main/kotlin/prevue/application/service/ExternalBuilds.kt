package prevue.application.service

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CancellationException
import prevue.domain.model.ExternalResult
import prevue.domain.model.Phrase
import prevue.domain.model.PreviewSpec
import prevue.domain.model.Verbatim
import prevue.domain.model.phrase
import prevue.domain.policy.ExternalPolicy
import prevue.domain.policy.ExternalPolicy.Plan
import prevue.domain.policy.StaleReasons
import prevue.domain.model.BuildChange
import prevue.application.port.Compiler
import prevue.domain.model.FailureKind
import prevue.application.port.GalleryShots
import prevue.application.port.SourceFileRepository

@SingleIn(AppScope::class)
class ExternalBuilds @Inject internal constructor(
    private val ws: Workspace,
    private val engine: Engine,
    private val compiler: Compiler,
    private val literals: LiteralPatches,
    private val live: LiveShot,
    private val boards: Boards,
    private val tabs: Tabs,
    private val gallery: GalleryShots,
    private val sources: SourceFileRepository,
) {
    suspend fun applyBuild(change: BuildChange, done: Boolean): ExternalResult = ws.exclusive { ed ->
        if (change.resources.isNotEmpty())
            ed.markStaleOnce(StaleReasons.RESOURCES, StaleReasons.resources(ws.nowInstant(), change.resources, ws.now.current?.file))
        if (change.buildFiles.isNotEmpty())
            ed.markStaleOnce(StaleReasons.BUILD_FILES, StaleReasons.buildFiles(ws.nowInstant(), change.buildFiles, ws.now.current?.file))
        if (done && change.built.isNotEmpty()) forgetGalleryFailures()
        if (ws.now.current == null) return@exclusive ExternalResult.NoPreview

        val p = ws.now.let { it.board?.focusCard?.spec ?: it.current }
        val own = change.own.isNotEmpty()
        val rebuilt = ws.graph.builtBy(change.own)
        when (val plan = ExternalPolicy.plan(change, done, p != null, rebuilt)) {
            Plan.Noted -> ExternalResult.Noted(ws.now.stale)
            Plan.NoPreview -> ExternalResult.NoPreview
            Plan.OutputsGone -> {
                ed.markStale(StaleReasons.BUILD, StaleReasons.outputsGone(ws.nowInstant(), change.built.map { it.location }))
                ExternalResult.OutputsGone
            }
            Plan.BuildPending -> {
                ed.markStale(StaleReasons.BUILD, StaleReasons.buildPending(ws.nowInstant(), change.built.map { it.location }, own))
                ExternalResult.BuildPending
            }
            is Plan.Redraw -> redraw(ed, change, p!!, plan.clear)
        }
    }

    private suspend fun forgetGalleryFailures() {
        try { gallery.forgetFailures() } catch (e: Exception) {
            if (e is CancellationException) throw e
            System.err.println("[prevue] 갤러리의 못 그린 기록을 잊지 못했다: $e")
        }
    }

    private suspend fun redraw(ed: WorkspaceEditor, change: BuildChange, previous: PreviewSpec, clear: List<String>): ExternalResult {
        clear.forEach { compiler.clearOverlay(it) }
        literals.externalBuild(clear)
        engine.buildChanged()
        val held = ws.now.board?.takeIf { it.needsGradleBuild }
        val preview = if (held != null) {
            tabs.afterBuild(ed, held) ?: run {
                ed.markStale(StaleReasons.BUILD, null)
                ed.markHiddenTabsStale()
                return ExternalResult.Noted(ws.now.stale)
            }
        } else {
            val owner = previous.file?.let(sources::source)?.module ?: ws.graph.home
            val className = previous.fqn.substringBeforeLast('.')
            if (!compiler.hasClass(owner, className))
                return pending(ed, change, previous, phrase("stale.classMissing", "class" to className))
            previous
        }
        val r = live.show(ed, preview, "gradle", LiveShot.Draw(deferMissing = true, newRound = true))
        if (r.shot.out.failure == FailureKind.NOT_FOUND)
            return pending(ed, change, preview, r.shot.out.message ?: Verbatim(""))
        val failure = if (r.ok) null else
            StaleReasons.redrawFailed(ws.nowInstant(), change.built.map { it.location }, change.own.isNotEmpty())
        ed.markStale(StaleReasons.BUILD, failure)
        if (r.ok) ed.markStale(StaleReasons.EXPECT_ACTUAL, null)
        val out = r.copy(stale = ws.now.stale)
        ed.update { it.withLastResult(out) }
        ed.markHiddenTabsStale()
        boards.fill("gradle", out.startedAtMs)
        return ExternalResult.Redrawn(out)
    }

    private fun pending(ed: WorkspaceEditor, change: BuildChange, preview: PreviewSpec, message: Phrase): ExternalResult {
        ed.markStale(StaleReasons.BUILD, StaleReasons.classPending(ws.nowInstant(), change.built.map { it.location }, preview.file, message))
        ed.markHiddenTabsStale()
        return ExternalResult.BuildPending
    }
}
