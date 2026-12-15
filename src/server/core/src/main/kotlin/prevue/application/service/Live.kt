package prevue.application.service

import prevue.application.domain.model.LiveLook
import prevue.application.lang.MonotonicClock
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.flow.StateFlow
import prevue.application.domain.model.Aim
import prevue.application.domain.model.Card
import prevue.application.domain.model.CardOverride
import prevue.application.domain.model.CardResult
import prevue.application.domain.model.LiveFrame
import prevue.application.domain.model.Miss
import prevue.application.domain.model.Pointed
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.RenderArtifact
import prevue.application.domain.model.EdgeToEdge
import prevue.application.domain.model.ScreenSize
import prevue.application.domain.model.SystemUi
import prevue.application.domain.model.ScrollResult
import prevue.application.domain.model.Selection
import prevue.application.domain.model.Settled
import prevue.application.domain.model.SettledShot
import prevue.application.domain.model.ShowResult
import prevue.application.domain.model.TouchResult
import prevue.application.domain.model.TypeResult
import prevue.application.domain.model.WorkspaceEvent
import prevue.application.domain.rule.Aiming
import prevue.application.domain.rule.NodeTarget
import prevue.application.domain.rule.ScrollPassed
import prevue.application.domain.rule.ScrollReport
import prevue.application.domain.rule.ScrollUntil
import prevue.application.domain.rule.Scrolling
import prevue.application.domain.rule.SessionResize
import prevue.application.domain.rule.Thumbnails
import prevue.application.port.SourceFileRepository

@SingleIn(AppScope::class)
@Inject
class Live(
    private val monotonic: MonotonicClock,
    private val ws: Workspace,
    private val engine: Engine,
    private val live: LiveShot,
    private val sources: SourceFileRepository,
) {
    val screen: StateFlow<LiveFrame?> get() = engine.screen
    val frames: StateFlow<LiveLoop.Report> get() = engine.frames
    val watching: StateFlow<Boolean> get() = engine.watching

    suspend fun watch(on: Boolean) = engine.watch(on)

    suspend fun touch(type: String, x: Int, y: Int, by: String, settle: Boolean, thumb: Boolean = false): TouchResult = ws.exclusive { ed ->
        val t = monotonic.nowNs()
        live.session(ed, t, by)?.let { return@exclusive TouchResult.Settled(it) }
        if (!thumb) return@exclusive press(ed, Press(type, x, y, by, settle, t), aim = null)
        val look = engine.look()
        if (!look.out.ok) return@exclusive TouchResult.Settled(live.finish(ed, look.out, null, t, by))
        val width = look.out.width
        press(ed, Press(type, Thumbnails.original(x, width), Thumbnails.original(y, width), by, settle, t), aim = null)
    }

    suspend fun touchAt(at: String, type: String, by: String, settle: Boolean): TouchResult = ws.exclusive { ed ->
        val spec = NodeTarget.parse(at) ?: return@exclusive TouchResult.Missed(Miss.BadAt(at))
        val t = monotonic.nowNs()
        live.session(ed, t, by)?.let { return@exclusive TouchResult.Settled(it) }
        val look = engine.look()
        if (!look.out.ok) return@exclusive TouchResult.Settled(live.finish(ed, look.out, null, t, by))
        when (val target = Aiming.aim(at, spec, look.tree)) {
            is Aiming.Target.Missed -> TouchResult.Missed(target.miss)
            is Aiming.Target.Hit -> press(ed, Press(type, target.aim.x, target.aim.y, by, settle, t), target.aim)
        }
    }

    private class Press(val type: String, val x: Int, val y: Int, val by: String, val settle: Boolean, val t: Long)

    private suspend fun press(ed: WorkspaceEditor, p: Press, aim: Aim?): TouchResult {
        val seq = engine.touch(p.type, p.x, p.y)
        if (!p.settle) return TouchResult.Sent(p.type, p.x, p.y, p.by).also { ws.emit(WorkspaceEvent.Touched(p.type, p.by)) }
        return TouchResult.Settled(live.settled(ed, engine.settled(seq), p.t, p.by), aim, listOf(p.x, p.y).takeIf { aim == null })
    }

    suspend fun type(text: String, by: String): TypeResult = ws.exclusive { ed ->
        val t = monotonic.nowNs()
        live.session(ed, t, by)?.let { return@exclusive TypeResult.Settled(it) }
        val (seq, why) = engine.type(text)
        why?.let { return@exclusive TypeResult.NoField(it) }
        TypeResult.Settled(live.settled(ed, engine.settled(seq), t, by))
    }

    suspend fun wheel(x: Int, y: Int, dx: Float, dy: Float, by: String): Boolean = ws.exclusive { ed ->
        if (live.session(ed, monotonic.nowNs(), by) != null) return@exclusive false
        engine.wheel(x, y, dx, dy).second.also { if (it) ws.emit(WorkspaceEvent.Touched("wheel", by)) }
    }

    suspend fun scroll(screens: Double?, horizontal: Boolean, at: String?, by: String, until: String? = null): ScrollResult = ws.exclusive { ed ->
        val spec = at?.let { NodeTarget.parse(it) ?: return@exclusive ScrollResult.Missed(Miss.BadAt(it)) }
        val target = until?.takeIf { it.isNotBlank() }?.let(ScrollUntil::parse)
        val t = monotonic.nowNs()
        live.session(ed, t, by)?.let { return@exclusive ScrollResult.Settled(it, null, moved = false) }
        val before = engine.look(semantics = true)
        if (!before.out.ok) return@exclusive ScrollResult.Settled(live.finish(ed, before.out, null, t, by), null, moved = false)
        val found = when (val p = Scrolling.pick(at, spec, horizontal, before.tree)) {
            is Scrolling.Picked.Missed -> return@exclusive ScrollResult.Missed(p.miss)
            is Scrolling.Picked.Found -> p
        }
        val box = found.container.box
        val amount = Scrolling.screens(screens, until != null)
        val side = ScrollReport.Pane(box, !horizontal, amount > 0, found.frame)
        val seek = target?.let { Scrolling.Seek(it, before.tree, side) }
        val passage = ScrollPassed(before.tree, side)
        if (seek != null && seek.whole(before.tree)) {
            val shot = engine.settledLatest(semantics = true)
            return@exclusive reported(live.settled(ed, shot, t, by), passage, shot.look, found, side.copy(moved = false), seek)
        }
        val seeker = Scrolling.Seeker(passage, seek, near = seek?.near(before.tree) == true)
        val roll = Scrolling.roll(box, amount, horizontal)
        val (seq, rolled) = engine.seek(roll.x, roll.y, roll.dx, roll.dy, roll.pieces, seeker)
        if (!rolled) return@exclusive ScrollResult.Missed(Miss.Broken(at ?: ""))
        val shot = engine.settled(seq, semantics = true)
        val after = shot.look
        reported(live.settled(ed, shot, t, by), passage, after, found, side.copy(moved = Scrolling.moved(before.tree, after.tree, box)), seek)
    }

    private fun reported(
        shot: ShowResult, passage: ScrollPassed, after: LiveLook, found: Scrolling.Picked.Found, pane: ScrollReport.Pane, seek: Scrolling.Seek?,
    ): ScrollResult {
        if (!after.out.ok) return ScrollResult.Settled(shot, found.container, pane.moved, sought = seek != null)
        val ours = { file: String -> sources.candidates(file).isNotEmpty() }
        val report = ScrollReport.of(passage.before, after.tree, pane, ours, passage)
        return ScrollResult.Settled(
            shot, found.container.copy(list = report.list), pane.moved, report.appeared, report.disappeared,
            sought = seek != null, found = seek?.found(after.tree, ours), passed = report.passed,
        )
    }

    suspend fun settle(settled: SettledShot): Unit = ws.exclusive { ed ->
        val current = ws.now.current ?: return@exclusive
        val out = settled.out
        if (out.preview.previewId != current.previewId || !engine.isLatest(settled)) return@exclusive
        val body = Settled(live.shot(out, null, monotonic.nowNs() - out.renderMs * 1_000_000, "interactive"), ws.now.stale, settled.stats)
        ed.update { it.copy(lastResult = body) }
        if (!ws.now.interactive && out.ok) {
            ed.updateBoard { b ->
                val i = b.cards.indexOfFirst { it.spec.previewId == current.previewId }
                if (i < 0) b else {
                    val shot = (b.cards[i].result as? CardResult.Drawn)?.shot ?: body.shot
                    val redrawn = live.restamped(shot).let { it.copy(out = it.out.copy(pixels = out.pixels)) }
                    b.record(i, b.gen, CardResult.Drawn(i, redrawn))
                }
            }
        }
    }

    suspend fun renderAt(ms: Long, by: String): ShowResult = ws.exclusive { ed ->
        val p = requireNotNull(ws.now.current) { "보여 주는 프리뷰가 없다 — 먼저 show" }
        val t = monotonic.nowNs()
        live.rendering(ed, p, by)
        val out = engine.renderAt(p, ms)
        live.finish(ed, out, null, t, by) { if (out.ok) it.copy(atMs = ms) else it }
    }

    suspend fun rerender(by: String): ShowResult = ws.exclusive { ed ->
        val p = requireNotNull(ws.now.current) { "보여 주는 프리뷰가 없다 — 먼저 show" }
        val t = monotonic.nowNs()
        live.finish(ed, engine.rerender(p), null, t, by).also { ed.update { it.copy(current = p) } }
    }

    suspend fun resize(size: ScreenSize, by: String): ShowResult? = ws.exclusive { ed -> overrideWithin(ed, by, size = size) }

    suspend fun sendSize(size: ScreenSize, by: String): Unit = ws.exclusive { ed -> adjust(ed, by, size, null, null, settle = false) }

    suspend fun setSystemUi(systemUi: SystemUi, by: String): ShowResult? = ws.exclusive { ed -> overrideWithin(ed, by, systemUi = systemUi) }

    suspend fun overrideWithin(
        ed: WorkspaceEditor, by: String, size: ScreenSize? = null, systemUi: SystemUi? = null, edgeToEdge: EdgeToEdge? = null,
    ): ShowResult? = when (val adjusted = adjust(ed, by, size, systemUi, edgeToEdge, settle = true)) {
        Adjusted.Unchanged, Adjusted.Sent -> null
        is Adjusted.Shown -> adjusted.result
    }

    private sealed interface Adjusted {
        data object Unchanged : Adjusted
        data object Sent : Adjusted
        data class Shown(val result: ShowResult) : Adjusted
    }

    private suspend fun adjust(
        ed: WorkspaceEditor, by: String, size: ScreenSize?, systemUi: SystemUi?, edgeToEdge: EdgeToEdge?, settle: Boolean,
    ): Adjusted {
        val now = ws.now.cardOverride
        if (now == null && CardOverride.isDefault(size, systemUi, edgeToEdge)) return Adjusted.Unchanged
        val target = overrideTarget()
        val next = ws.now.adjustedOverride(target.previewId, size, systemUi, edgeToEdge)
        if (next == now) return Adjusted.Unchanged
        val before = ws.now.sized(target)
        ed.update { it.copy(cardOverride = next) }
        val after = ws.now.sized(target)
        if (ws.now.current == before && ws.now.reopensToResize != after.previewId) inPlace(ed, by, before, after, settle)?.let { return it }
        val sameBars = (next?.edgeToEdge ?: EdgeToEdge.AUTO) == (now?.edgeToEdge ?: EdgeToEdge.AUTO) &&
            (next?.systemUi ?: SystemUi.ANNOTATED) == (now?.systemUi ?: SystemUi.ANNOTATED)
        return Adjusted.Shown(live.show(ed, target, by, LiveShot.Draw(keepPostures = sameBars, attach = true)))
    }

    private suspend fun inPlace(ed: WorkspaceEditor, by: String, before: PreviewSpec, after: PreviewSpec, settle: Boolean): Adjusted? =
        when (val change = SessionResize.between(before, after)) {
            SessionResize.Change.Same -> Adjusted.Unchanged
            SessionResize.Change.Reopen -> null
            is SessionResize.Change.InPlace -> when {
                !engine.resize(after, change.widthDp, change.heightDp) -> null
                settle -> Adjusted.Shown(live.resizedSettled(ed, after, by))
                else -> Adjusted.Sent.also { live.resized(ed, after) }
            }
        }

    private fun overrideTarget(): PreviewSpec {
        val s = ws.now
        val b = requireNotNull(s.board) { "보여 주는 프리뷰가 없다 — 먼저 show" }
        require(s.interactive) { "인터랙티브 카드에서만 크기 · 시스템 UI를 바꾼다 — prevue focus <index> --on" }
        return b.focusCard.spec
    }

    suspend fun select(file: String, line: Int, at: Pointed, by: String): Selection = ws.exclusive { ed ->
        val onLive = (ws.now.interactive || ws.now.board == null) && (at.previewId == null || at.previewId == ws.now.current?.previewId)
        if (onLive) live.catchUp(ed, by)
        val card = if (onLive) null else ws.now.board?.cards?.firstOrNull { it.spec.previewId == at.previewId }
        val (image, tree) = pictureOf(card)
        val sel = Selection(
            ref = "@$file#L$line", file = file, line = line, node = at.node, chain = at.chain, userChain = at.userChain ?: at.chain,
            bounds = at.bounds, preview = card?.spec ?: ws.now.current, image = image?.absolutePath, tree = tree?.absolutePath,
            interactive = ws.now.interactive, by = by, at = ws.nowInstant().toString(),
        )
        ed.update { it.copy(selection = sel, selectionTab = it.activeTab) }
        sel
    }

    private fun pictureOf(card: Card?): Pair<RenderArtifact?, RenderArtifact?> {
        val result = card?.result ?: return ws.now.lastResult?.image to ws.now.lastResult?.tree
        val out = (result as? CardResult.Drawn)?.shot?.out
        return out?.image to out?.tree
    }
}
