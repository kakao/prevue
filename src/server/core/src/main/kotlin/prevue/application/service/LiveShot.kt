package prevue.application.service

import prevue.domain.model.Blocker
import prevue.domain.model.ensure
import prevue.domain.model.phrase
import prevue.domain.model.SourceFile
import prevue.common.MonotonicClock
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CancellationException
import prevue.domain.model.Postures
import prevue.domain.model.ReloadResult
import prevue.domain.model.Work
import prevue.domain.model.CardResult
import prevue.domain.model.orBlocked
import prevue.domain.policy.buildPending
import prevue.common.runCatchingCancellable
import prevue.application.port.PendingRender
import prevue.domain.model.CompileResult
import prevue.domain.model.PreviewSpec
import prevue.domain.model.RenderOutput
import prevue.domain.model.FailureKind
import prevue.domain.model.Settled
import prevue.domain.model.Shot
import prevue.domain.model.ShowResult
import prevue.domain.model.WorkspaceEvent
import prevue.domain.policy.StaleReasons

@SingleIn(AppScope::class)
@Inject
internal class LiveShot(private val monotonic: MonotonicClock, private val ws: Workspace, private val engine: Engine) {
    suspend fun show(ed: WorkspaceEditor, spec: PreviewSpec, by: String, draw: Draw = Draw(), save: SaveDraw? = null): ShowResult = try {
        paint(ed, spec, by, draw, save)
    } finally {
        if (draw.attach) {
            val at = ws.nowMs()
            ed.update { it.copy(focusAttachedAt = at) }
        }
    }

    private suspend fun paint(ed: WorkspaceEditor, spec: PreviewSpec, by: String, draw: Draw, save: SaveDraw?): ShowResult {
        val startedNs = save?.t0 ?: monotonic.nowNs()
        val at = draw.since ?: ws.nowMs()
        val sized = ws.now.sized(spec)
        if (!draw.quiet) rendering(ed, sized, by)
        if (!draw.keepPostures) dropPostures(ed)
        val shown = engine.show(sized, ws.now.interactive)
        val pending = save?.repair?.invoke(shown) ?: shown
        val out = pending.out
        if (draw.deferMissing && out.failure == FailureKind.NOT_FOUND) {
            ed.update { it.copy(work = null) }
            return ShowResult(shot(pending, null, startedNs, by), ws.now.stale)
        }
        if (draw.newRound) ed.updateBoard { it.advance() }
        val kept = keepPosture(out)
        ed.update { state ->
            val reopens = if (out.reopensToResize) sized.previewId else state.reopensToResize.takeUnless { it == sized.previewId }
            state.copy(current = sized, reopensToResize = reopens)
        }
        val result = finish(ed, pending, save?.compile, startedNs, by) { drawn ->
            drawn.copy(startedAtMs = at).let { save?.extra?.invoke(it) ?: it }
        }
        if (draw.attach) println("[prevue] 인터랙티브 그림 ${sized.previewId} ${monotonic.elapsedMs(startedNs)}ms ${out.width}x${out.height} ($by)")
        if (ws.now.board?.focusCard?.spec?.previewId == sized.previewId) recordFocus(ed, result.shot)
        seedPostures(ed, out.ok, kept, draw.keepPostures)
        return result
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
        val (base, size) = ws.now.shownTarget()?.takeIf { Postures.planned(it.second) } ?: return null
        return engine.keepImage(out, Postures.idOf(base, size))
    }

    private fun dropPostures(ed: WorkspaceEditor) {
        if (ws.now.postures != null) ed.update { it.copy(postures = null) }
    }

    private suspend fun seedPostures(ed: WorkspaceEditor, liveOk: Boolean, kept: PendingRender?, keep: Boolean) {
        val (base, size) = ws.now.shownTarget() ?: return dropPostures(ed)
        if (!liveOk && !keep) return dropPostures(ed)
        val shot = kept?.let { k ->
            try { shot(k, null, monotonic.nowNs(), POSTURE) } catch (e: Exception) { if (e is CancellationException) throw e; null }
        }
        ed.update { state ->
            val prev = state.postures?.takeIf { keep && it.spec.previewId == base.previewId }?.carriedTo(size)
            val round = prev?.round ?: (state.postureRound + 1)
            val shots = prev?.shots.orEmpty() + listOfNotNull(shot?.let { size to it })
            state.copy(postures = Postures(base, round, shots, prev?.misses.orEmpty()), postureRound = maxOf(state.postureRound, round))
        }
    }

    suspend fun fresh(ed: WorkspaceEditor, spec: PreviewSpec, by: String): Shot? = runCatchingCancellable {
        val startedNs = monotonic.nowNs()
        val pending = engine.show(spec, ws.now.interactive)
        ed.update { it.copy(current = spec) }
        shot(pending, null, startedNs, by).takeIf { it.out.ok }
    }.getOrNull()

    suspend fun shot(pending: PendingRender, compile: CompileResult?, t0: Long, by: String): Shot {
        val written = pending.written()
        val revision = ws.nowMs()
        return Shot(written, compile, monotonic.elapsedMs(t0), by, artifactRevision = revision)
    }

    suspend fun finish(
        ed: WorkspaceEditor, pending: PendingRender, compile: CompileResult?, t0: Long, by: String, extra: (ShowResult) -> ShowResult = { it },
    ): ShowResult {
        val at = ws.nowMs()
        val renderedNs = monotonic.nowNs()
        if (compile?.ok == true && ws.now.buildPending) ed.markStale(StaleReasons.BUILD, null)
        dumpOutdated(ed, pending.out)
        val drawn = extra(ShowResult(shot(pending, compile, t0, by), ws.now.stale))
        val result = if (ws.now.warm) drawn else drawn.copy(coldMs = drawn.startedAtMs?.let { drawn.shot.artifactRevision - it } ?: drawn.shot.totalMs)
        val stamp = ws.nowInstant().toString()
        ed.update {
            it.withLastResult(result).copy(lastRenderMs = at, lastRenderNs = renderedNs, lastShown = result,
                boardFill = null, work = null, shownBy = by, shownAt = stamp, warm = true)
        }
        return result
    }

    fun dumpOutdated(ed: WorkspaceEditor, out: RenderOutput) {
        StaleReasons.missingRClass(ws.nowInstant(), out)?.let { ed.markStaleOnce(StaleReasons.BUILD_FILES, it) }
    }

    fun rendering(ed: WorkspaceEditor, spec: PreviewSpec, by: String) {
        ed.update { it.copy(work = Work.Rendering(spec, by)) }
        ws.emit(WorkspaceEvent.NewTask)
    }

    fun compiling(ed: WorkspaceEditor, files: List<SourceFile>, by: String) {
        ed.update { it.copy(work = Work.Compiling(files, by)) }
    }

    fun failed(ed: WorkspaceEditor, failed: ReloadResult.CompileFailed, recordLast: Boolean) {
        val stamp = ws.nowInstant().toString()
        val at = ws.nowMs()
        ed.update { state ->
            val next = if (recordLast) state.withLastResult(failed) else state
            next.copy(
                lastShown = failed, boardFill = null, shownBy = failed.by, shownAt = stamp,
                lastCompileFailure = failed, lastCompileFailureAtMs = at, work = null,
            )
        }
    }

    fun drawablePreview(): PreviewSpec {
        ensure(ws.now.board?.needsGradleBuild != true) { phrase("stale.expectActual.remedy") }
        return ws.now.current.orBlocked(Blocker.NothingShown)
    }

    suspend fun catchUp(ed: WorkspaceEditor, by: String): ShowResult? {
        if (ws.now.board?.needsGradleBuild == true) return null
        val current = ws.now.current ?: return null
        if (!engine.changed()) {
            engine.unrecorded?.let { settle(ed, it) }
            return null
        }
        val startedNs = monotonic.nowNs()
        return finish(ed, engine.rerender(current), null, startedNs, by)
    }

    suspend fun settle(ed: WorkspaceEditor, settled: SettledShot) {
        val current = ws.now.current ?: return
        val out = settled.pending.out
        if (out.preview.previewId != current.previewId || !engine.take(settled)) return
        val failed = ws.now.lastResult as? ReloadResult.CompileFailed
        if (ws.now.interactive && failed?.preview?.previewId == current.previewId) return
        val body = Settled(shot(settled.pending, null, monotonic.nowNs() - out.renderMs * 1_000_000, "interactive"), ws.now.stale, settled.stats)
        ed.update { it.withLastResult(body) }
        if (ws.now.interactive || !out.ok) return
        ed.updateBoard { board ->
            val index = board.cards.indexOfFirst { it.spec.previewId == current.previewId }
            if (index < 0) board else {
                val before = (board.cards[index].takeIf { it.writing == null }?.result as? CardResult.Drawn)?.shot ?: body.shot
                val redrawn = restamped(before).let { it.copy(out = it.out.copy(pixels = out.pixels)) }
                board.record(index, board.gen, CardResult.Drawn(index, redrawn))
            }
        }
    }

    suspend fun session(ed: WorkspaceEditor, startedNs: Long, by: String): ShowResult? {
        val current = drawablePreview()
        val opened = engine.ensure(current, ws.now.interactive) ?: return null
        return if (opened.out.ok) null else finish(ed, opened, null, startedNs, by)
    }

    suspend fun settled(ed: WorkspaceEditor, shot: SettledShot, startedNs: Long, by: String): ShowResult =
        finish(ed, shot.pending, null, startedNs, by) { it.copy(frames = shot.frames, settled = shot.settled) }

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
