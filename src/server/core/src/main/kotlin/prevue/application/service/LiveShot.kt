package prevue.application.service

import prevue.application.domain.model.SourceFile
import prevue.application.lang.MonotonicClock
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CancellationException
import prevue.application.domain.model.Postures
import prevue.application.domain.model.ReloadResult
import prevue.application.domain.model.Work
import prevue.application.domain.model.CardResult
import prevue.application.domain.rule.buildPending
import prevue.application.lang.runCatchingCancellable
import prevue.application.port.PendingRender
import prevue.application.domain.model.CompileResult
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.RenderOutput
import prevue.application.domain.model.FailureKind
import prevue.application.domain.model.Settled
import prevue.application.domain.model.Shot
import prevue.application.domain.model.ShowResult
import prevue.application.domain.model.WorkspaceEvent
import prevue.application.domain.rule.StaleReasons

@SingleIn(AppScope::class)
@Inject
class LiveShot(private val monotonic: MonotonicClock, private val ws: Workspace, private val engine: Engine) {
    suspend fun show(ed: WorkspaceEditor, spec: PreviewSpec, by: String, draw: Draw = Draw(), save: SaveDraw? = null): ShowResult = try {
        paint(ed, spec, by, draw, save)
    } finally {
        if (draw.attach) {
            val at = ws.nowMs()
            ed.update { it.copy(focusAttachedAt = at) }
        }
    }

    private suspend fun paint(ed: WorkspaceEditor, spec: PreviewSpec, by: String, draw: Draw, save: SaveDraw?): ShowResult {
        val t = save?.t0 ?: monotonic.nowNs()
        val at = draw.since ?: ws.nowMs()
        val p = ws.now.sized(spec)
        if (!draw.quiet) rendering(ed, p, by)
        if (!draw.keepPostures) dropPostures(ed)
        val shown = engine.show(p, ws.now.interactive)
        val pending = save?.repair?.invoke(shown) ?: shown
        val out = pending.out
        if (draw.deferMissing && out.failure == FailureKind.NOT_FOUND) {
            ed.update { it.copy(work = null) }
            return ShowResult(shot(pending, null, t, by), ws.now.stale)
        }
        if (draw.newRound) ed.updateBoard { it.advance() }
        val kept = keepPosture(out)
        ed.update { state ->
            val reopens = if (out.reopensToResize) p.previewId else state.reopensToResize.takeUnless { it == p.previewId }
            state.copy(current = p, reopensToResize = reopens)
        }
        val r = finish(ed, pending, save?.compile, t, by) { drawn ->
            drawn.copy(startedAtMs = at).let { save?.extra?.invoke(it) ?: it }
        }
        if (draw.attach) println("[prevue] 인터랙티브 그림 ${p.previewId} ${monotonic.elapsedMs(t)}ms ${out.width}x${out.height} ($by)")
        if (ws.now.board?.focusCard?.spec?.previewId == p.previewId) recordFocus(ed, r.shot)
        seedPostures(ed, out.ok, kept, draw.keepPostures)
        return r
    }

    suspend fun resized(ed: WorkspaceEditor, next: PreviewSpec) {
        ed.update { it.copy(current = next) }
        seedPostures(ed, liveOk = true, kept = null, keep = true)
    }

    suspend fun resizedSettled(ed: WorkspaceEditor, next: PreviewSpec, by: String): ShowResult {
        val startNs = monotonic.nowNs()
        resized(ed, next)
        val shown = settled(ed, engine.settledLatest(), startNs, by)
        if (ws.now.board?.focusCard?.spec?.previewId == next.previewId) recordFocus(ed, shown.shot)
        return shown
    }

    private fun keepPosture(out: RenderOutput): PendingRender? {
        if (!out.ok) return null
        val (base, d) = ws.now.shownTarget()?.takeIf { Postures.planned(it.second) } ?: return null
        return engine.keepImage(out, Postures.idOf(base, d))
    }

    private fun dropPostures(ed: WorkspaceEditor) {
        if (ws.now.postures != null) ed.update { it.copy(postures = null) }
    }

    private suspend fun seedPostures(ed: WorkspaceEditor, liveOk: Boolean, kept: PendingRender?, keep: Boolean) {
        val (base, d) = ws.now.shownTarget() ?: return dropPostures(ed)
        if (!liveOk && !keep) return dropPostures(ed)
        val shot = kept?.let { k ->
            try { shot(k, null, monotonic.nowNs(), POSTURE) } catch (e: Exception) { if (e is CancellationException) throw e; null }
        }
        ed.update { s ->
            val prev = s.postures?.takeIf { keep && it.spec.previewId == base.previewId }?.carriedTo(d)
            val round = prev?.round ?: (s.postureRound + 1)
            val shots = prev?.shots.orEmpty() + listOfNotNull(shot?.let { d to it })
            s.copy(postures = Postures(base, round, shots, prev?.misses.orEmpty()), postureRound = maxOf(s.postureRound, round))
        }
    }

    suspend fun fresh(ed: WorkspaceEditor, p: PreviewSpec, by: String): Shot? = runCatchingCancellable {
        val t = monotonic.nowNs()
        val pending = engine.show(p, ws.now.interactive)
        ed.update { it.copy(current = p) }
        shot(pending, null, t, by).takeIf { it.out.ok }
    }.getOrNull()

    suspend fun shot(pending: PendingRender, compile: CompileResult?, t0: Long, by: String): Shot {
        val written = pending.written()
        val t = ws.nowMs()
        return Shot(written, compile, monotonic.elapsedMs(t0), by, artifactRevision = t)
    }

    suspend fun finish(
        ed: WorkspaceEditor, pending: PendingRender, compile: CompileResult?, t0: Long, by: String, extra: (ShowResult) -> ShowResult = { it },
    ): ShowResult {
        val at = ws.nowMs()
        val renderedNs = monotonic.nowNs()
        if (compile?.ok == true && ws.now.buildPending) ed.markStale(StaleReasons.BUILD, null)
        dumpOutdated(ed, pending.out)
        val drawn = extra(ShowResult(shot(pending, compile, t0, by), ws.now.stale))
        val r = if (ws.now.warm) drawn else drawn.copy(coldMs = drawn.startedAtMs?.let { drawn.shot.artifactRevision - it } ?: drawn.shot.totalMs)
        val stamp = ws.nowInstant().toString()
        ed.update {
            it.copy(lastRenderMs = at, lastRenderNs = renderedNs, lastResult = r, lastShown = r,
                boardFill = null, work = null, shownBy = by, shownAt = stamp, warm = true)
        }
        return r
    }

    fun dumpOutdated(ed: WorkspaceEditor, out: RenderOutput) {
        StaleReasons.missingRClass(ws.nowInstant(), out)?.let { ed.markStaleOnce(StaleReasons.BUILD_FILES, it) }
    }

    fun rendering(ed: WorkspaceEditor, p: PreviewSpec, by: String) {
        ed.update { it.copy(work = Work.Rendering(p, by)) }
        ws.emit(WorkspaceEvent.NewTask)
    }

    fun compiling(ed: WorkspaceEditor, files: List<SourceFile>, by: String) {
        ed.update { it.copy(work = Work.Compiling(files, by)) }
    }

    fun failed(ed: WorkspaceEditor, failed: ReloadResult.CompileFailed, recordLast: Boolean) {
        val stamp = ws.nowInstant().toString()
        val at = ws.nowMs()
        ed.update { s ->
            s.copy(
                lastResult = if (recordLast) failed else s.lastResult, lastShown = failed, boardFill = null, shownBy = failed.by, shownAt = stamp,
                lastCompileFailure = failed, lastCompileFailureAtMs = at, work = null,
            )
        }
    }

    suspend fun catchUp(ed: WorkspaceEditor, by: String): ShowResult? {
        val p = ws.now.current ?: return null
        if (!engine.changed()) {
            engine.unrecorded?.let { settle(ed, it) }
            return null
        }
        val t = monotonic.nowNs()
        return finish(ed, engine.rerender(p), null, t, by)
    }

    suspend fun settle(ed: WorkspaceEditor, settled: SettledShot) {
        val current = ws.now.current ?: return
        val out = settled.pending.out
        if (out.preview.previewId != current.previewId || !engine.take(settled)) return
        val body = Settled(shot(settled.pending, null, monotonic.nowNs() - out.renderMs * 1_000_000, "interactive"), ws.now.stale, settled.stats)
        ed.update { it.copy(lastResult = body) }
        if (ws.now.interactive || !out.ok) return
        ed.updateBoard { board ->
            val index = board.cards.indexOfFirst { it.spec.previewId == current.previewId }
            if (index < 0) board else {
                val before = (board.cards[index].result as? CardResult.Drawn)?.shot ?: body.shot
                val redrawn = restamped(before).let { it.copy(out = it.out.copy(pixels = out.pixels)) }
                board.record(index, board.gen, CardResult.Drawn(index, redrawn))
            }
        }
    }

    suspend fun session(ed: WorkspaceEditor, t: Long, by: String): ShowResult? {
        val p = requireNotNull(ws.now.current) { "보여 주는 프리뷰가 없다" }
        val opened = engine.ensure(p, ws.now.interactive) ?: return null
        return if (opened.out.ok) null else finish(ed, opened, null, t, by)
    }

    suspend fun settled(ed: WorkspaceEditor, shot: SettledShot, t: Long, by: String): ShowResult =
        finish(ed, shot.pending, null, t, by) { it.copy(frames = shot.frames, settled = shot.settled) }

    fun recordFocus(ed: WorkspaceEditor, shot: Shot) {
        ed.updateBoard { it.record(it.focus, it.gen, CardResult.Drawn(it.focus, shot)) }
    }

    private fun restamped(shot: Shot): Shot = shot.copy(artifactRevision = ws.nowMs())

    data class Draw(
        val since: Long? = null, val keepPostures: Boolean = false, val deferMissing: Boolean = false, val attach: Boolean = false,
        val newRound: Boolean = false, val quiet: Boolean = false,
    )

    class SaveDraw(
        val compile: CompileResult?, val t0: Long, val repair: suspend (PendingRender) -> PendingRender, val extra: (ShowResult) -> ShowResult,
    )

    companion object {
        const val POSTURE = "posture"
    }
}
