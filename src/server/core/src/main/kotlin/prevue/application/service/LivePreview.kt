package prevue.application.service

import prevue.application.port.LiveLook
import prevue.common.MonotonicClock
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.StateFlow
import prevue.domain.model.ActionAssessment
import prevue.domain.model.ActionOutcome
import prevue.domain.model.ActionResult
import prevue.domain.model.Aim
import prevue.domain.model.Blocker
import prevue.domain.model.Card
import prevue.domain.model.CardOverride
import prevue.domain.model.CardResult
import prevue.domain.model.ComposableOrigin
import prevue.domain.model.Cover
import prevue.domain.model.LiveFrame
import prevue.domain.model.FrameReport
import prevue.domain.model.LiveTree
import prevue.domain.model.Miss
import prevue.domain.model.Pointed
import prevue.domain.model.Popup
import prevue.domain.model.PreviewSpec
import prevue.domain.model.RenderArtifact
import prevue.domain.model.EdgeToEdge
import prevue.domain.model.ScreenSize
import prevue.domain.model.SystemUi
import prevue.domain.model.ScrollResult
import prevue.domain.model.Selection
import prevue.domain.model.SelectionOrigin
import prevue.domain.model.ShowResult
import prevue.domain.model.TouchResult
import prevue.domain.model.TextEntry
import prevue.domain.model.TypeResult
import prevue.domain.model.WorkspaceEvent
import prevue.domain.model.orBlocked
import prevue.domain.model.requireUnblocked
import prevue.domain.policy.ActionPolicy
import prevue.domain.policy.Aiming
import prevue.domain.policy.NodeTarget
import prevue.domain.policy.ScrollPassed
import prevue.domain.policy.ScrollReport
import prevue.domain.policy.ScrollUntil
import prevue.domain.policy.Scrolling
import prevue.domain.policy.SessionResize
import prevue.domain.policy.Thumbnails
import prevue.application.port.SourceFileRepository
import prevue.domain.model.RenderAnswer
import prevue.domain.policy.RenderPolicy

@SingleIn(AppScope::class)
class LivePreview @Inject internal constructor(
    private val monotonic: MonotonicClock,
    private val ws: Workspace,
    private val engine: Engine,
    private val live: LiveShot,
    private val sources: SourceFileRepository,
    private val catalog: PreviewCatalog,
) {
    val screen: StateFlow<LiveFrame?> get() = engine.screen
    val frames: StateFlow<FrameReport> get() = engine.frames
    val watching: StateFlow<Boolean> get() = engine.watching

    suspend fun watch(on: Boolean) = engine.watch(on)

    suspend fun touch(type: String, x: Int, y: Int, by: String, settle: Boolean, thumb: Boolean = false): TouchResult = ws.exclusive { ed ->
        val startNs = monotonic.nowNs()
        live.session(ed, startNs, by)?.let { return@exclusive TouchResult.Settled(it, inputSent = false) }
        if (!thumb) return@exclusive press(ed, Press(type, x, y, by, settle, startNs), aim = null)
        val look = engine.look()
        if (!look.out.ok) return@exclusive TouchResult.Settled(live.finish(ed, look.pending, null, startNs, by), inputSent = false)
        val width = look.out.width
        press(ed, Press(type, Thumbnails.original(x, width), Thumbnails.original(y, width), by, settle, startNs), aim = null)
    }

    suspend fun touchAt(at: String, type: String, by: String, settle: Boolean): TouchResult = ws.exclusive { ed ->
        val spec = NodeTarget.parse(at) ?: return@exclusive TouchResult.Missed(Miss.BadAt(at))
        val startNs = monotonic.nowNs()
        live.session(ed, startNs, by)?.let { return@exclusive TouchResult.Settled(it, inputSent = false) }
        val look = engine.look()
        if (!look.out.ok) return@exclusive TouchResult.Settled(live.finish(ed, look.pending, null, startNs, by), inputSent = false)
        when (val target = Aiming.aim(at, spec, look.tree)) {
            is Aiming.Target.Missed -> TouchResult.Missed(target.miss)
            is Aiming.Target.Hit -> pressUncovered(ed, at, Press(type, target.aim.x, target.aim.y, by, settle, startNs), target.aim, look.tree)
        }
    }

    private suspend fun pressUncovered(ed: WorkspaceEditor, at: String, press: Press, aim: Aim, tree: LiveTree): TouchResult {
        val cover = if (Aiming.startsPress(press.type)) engine.cover(aim.node, press.x, press.y) else Cover.Clear
        return when (cover) {
            Cover.Clear -> press(ed, press, aim)
            is Cover.By -> TouchResult.Missed(Miss.Covered(at, Aiming.coverer(cover.path, tree, ::isOurs)))
            is Cover.Unknown -> press(ed, press, aim).warned("다른 요소에 덮였는지 확인하지 못하고 눌렀다 — 그림에서 확인한다: ${cover.why}")
        }
    }

    private fun TouchResult.warned(why: String): TouchResult {
        if (this !is TouchResult.Settled) return this
        val out = result.shot.out
        return copy(result = result.copy(shot = result.shot.copy(out = out.copy(warnings = out.warnings + why))))
    }

    private class Press(val type: String, val x: Int, val y: Int, val by: String, val settle: Boolean, val startNs: Long)

    private suspend fun press(ed: WorkspaceEditor, press: Press, aim: Aim?): TouchResult {
        val seq = engine.touch(press.type, press.x, press.y)
        if (!press.settle) return TouchResult.Sent(press.type, press.x, press.y, press.by).also { ws.emit(WorkspaceEvent.Touched(press.type, press.by)) }
        val shown = live.settled(ed, engine.settled(seq), press.startNs, press.by)
        return TouchResult.Settled(shown, inputSent = true, aim, listOf(press.x, press.y).takeIf { aim == null })
    }

    suspend fun type(text: String, by: String): TypeResult = ws.exclusive { ed ->
        val startNs = monotonic.nowNs()
        live.session(ed, startNs, by)?.let { return@exclusive TypeResult.Settled(it, commit = null) }
        val (seq, entry) = engine.type(text)
        when (entry) {
            is TypeResult.Rejected -> entry
            is TextEntry.Commit -> TypeResult.Settled(live.settled(ed, engine.settled(seq), startNs, by), entry)
        }
    }

    suspend fun wheel(x: Int, y: Int, dx: Float, dy: Float, by: String): Boolean = ws.exclusive { ed ->
        if (live.session(ed, monotonic.nowNs(), by) != null) return@exclusive false
        engine.wheel(x, y, dx, dy).second.also { if (it) ws.emit(WorkspaceEvent.Touched("wheel", by)) }
    }

    suspend fun scroll(screens: Double?, horizontal: Boolean, at: String?, by: String, until: String? = null): ScrollResult = ws.exclusive { ed ->
        val spec = at?.let { NodeTarget.parse(it) ?: return@exclusive ScrollResult.Missed(Miss.BadAt(it)) }
        val target = until?.let(ScrollUntil::parse)
        val startNs = monotonic.nowNs()
        live.session(ed, startNs, by)?.let { return@exclusive ScrollResult.Settled(it, inputSent = false, container = null, moved = false) }
        val before = engine.look(semantics = true)
        if (!before.out.ok) {
            val failed = live.finish(ed, before.pending, null, startNs, by)
            return@exclusive ScrollResult.Settled(failed, inputSent = false, container = null, moved = false)
        }
        val found = when (val picked = Scrolling.pick(at, spec, horizontal, before.tree, front(spec, before.tree))) {
            is Scrolling.Picked.Missed -> return@exclusive ScrollResult.Missed(picked.miss)
            is Scrolling.Picked.Found -> picked
        }
        val course = Scrolling.course(found, Scrolling.screens(screens, target != null), horizontal, before.tree)
        val seek = target?.let { Scrolling.Seek(it, before.tree, course.pane, course.around) }
        val ride = Ride(ed, by, startNs, found, course, ScrollPassed(before.tree, course.pane), seek)
        when {
            seek?.whole == true -> ride.landed(engine.settledLatest(semantics = true), inputSent = false)
            rollsElsewhere(found, course.roll) -> ScrollResult.Missed(behind(found, course.roll, before.tree))
            else -> ride.rolled()
        }
    }

    private class Ride(
        val ed: WorkspaceEditor, val by: String, val startNs: Long, val found: Scrolling.Picked.Found, val course: Scrolling.Course,
        val passage: ScrollPassed, val seek: Scrolling.Seek?,
    )

    private suspend fun Ride.rolled(): ScrollResult {
        val roll = course.roll
        val wheel = engine.seek(roll.x, roll.y, roll.dx, roll.dy, roll.pieces, ScrollRider(passage, seek))
        if (!wheel.ok) return ScrollResult.Missed(Miss.Broken(found.container.at.orEmpty(), wheel.delivery))
        return landed(engine.settled(wheel.seq, semantics = true), inputSent = true)
    }

    private suspend fun Ride.landed(shot: SettledShot, inputSent: Boolean): ScrollResult {
        val shown = live.settled(ed, shot, startNs, by)
        val pane = course.pane
        val moved = inputSent && Scrolling.moved(passage.before, shot.look.tree, pane.box, pane.window)
        return ScrollResult.Settled(shown, inputSent, found.container, moved, target = seek?.observed).reported(passage, shot.look, pane, seek)
    }

    private suspend fun front(aimed: NodeTarget.Spec?, tree: LiveTree): Popup? =
        if (aimed == null) engine.popupAt(tree.width / 2, tree.height / 2) else null

    private suspend fun rollsElsewhere(found: Scrolling.Picked.Found, roll: Scrolling.Roll): Boolean =
        found.node != null && (engine.popupAt(roll.x, roll.y)?.id ?: 0) != found.window

    private suspend fun behind(found: Scrolling.Picked.Found, roll: Scrolling.Roll, tree: LiveTree): Miss.Behind {
        val cover = found.node?.let { engine.cover(it, roll.x, roll.y) } as? Cover.By
        return Miss.Behind(found.container.at.orEmpty(), cover?.let { by -> Aiming.coverer(by.path, tree, ::isOurs) })
    }

    private fun isOurs(file: String) = sources.candidates(file).isNotEmpty()

    private fun ScrollResult.Settled.reported(
        passage: ScrollPassed, after: LiveLook, pane: ScrollReport.Pane, seek: Scrolling.Seek?,
    ): ScrollResult.Settled {
        if (!after.out.ok) return this
        val report = ScrollReport.of(passage.before, after.tree, pane.copy(moved = moved), ::isOurs, passage)
        val match = seek?.found(after.tree, ::isOurs)
        return copy(
            target = seek?.let { if (match?.whole == true) ActionOutcome.SUCCEEDED else ActionOutcome.FAILED },
            container = container?.copy(list = report.list), appeared = report.appeared, disappeared = report.disappeared,
            found = match?.item, passed = report.passed,
        )
    }

    suspend fun recordSettledShots() {
        engine.shots.collect { shot ->
            if (shot.claimed) return@collect
            try {
                ws.exclusive { ed -> live.settle(ed, shot) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failed: Exception) {
                System.err.println("[prevue] 정착을 기록하지 못했다: $failed")
            }
        }
    }

    suspend fun renderAt(ms: Long, by: String): ShowResult = ws.exclusive { ed ->
        val current = ws.now.current.orBlocked(Blocker.NothingShown)
        val startNs = monotonic.nowNs()
        live.rendering(ed, current, by)
        val pending = engine.renderAt(current, ms)
        live.finish(ed, pending, null, startNs, by) { if (pending.out.ok) it.copy(atMs = ms) else it }
    }

    suspend fun rerender(by: String): ShowResult = ws.exclusive { ed ->
        val current = ws.now.current.orBlocked(Blocker.NothingShown)
        val startNs = monotonic.nowNs()
        live.finish(ed, engine.rerender(current), null, startNs, by).also { ed.update { it.copy(current = current) } }
    }

    suspend fun resize(size: ScreenSize, by: String): ShowResult? = ws.exclusive { ed -> overrideWithin(ed, by, size = size) }

    suspend fun sendSize(size: ScreenSize, by: String): Unit = ws.exclusive { ed -> adjust(ed, by, size, null, null, settle = false) }

    suspend fun setSystemUi(systemUi: SystemUi, by: String): ShowResult? = ws.exclusive { ed -> overrideWithin(ed, by, systemUi = systemUi) }

    internal suspend fun overrideWithin(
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
        val state = ws.now
        val board = state.board.orBlocked(Blocker.NothingShown)
        requireUnblocked(state.interactive) { Blocker.NotInteractive }
        return board.focusCard.spec
    }

    suspend fun select(file: String, line: Int, at: Pointed, by: String): Selection = ws.exclusive { ed ->
        val onLive = (ws.now.interactive || ws.now.board == null) && (at.previewId == null || at.previewId == ws.now.current?.previewId)
        val card = if (onLive) null else ws.now.board?.cards?.firstOrNull { it.spec.previewId == at.previewId }
        val (image, tree) = pictureOf(card)
        val sel = Selection(
            ref = "@$file#L$line", file = file, line = line, node = at.node, origin = originOf(at), chain = at.chain, userChain = at.userChain ?: at.chain,
            bounds = at.bounds, preview = card?.spec ?: ws.now.current, image = image?.absolutePath, tree = tree?.absolutePath,
            interactive = ws.now.interactive, by = by, at = ws.nowInstant().toString(),
        )
        ed.update { it.copy(selection = sel, selectionTab = it.activeTab) }
        sel
    }

    private fun originOf(at: Pointed): SelectionOrigin? = at.origin?.let { kind ->
        SelectionOrigin(kind, at.node?.takeIf { kind == ComposableOrigin.PROJECT }?.let(catalog::moduleOf))
    }

    private fun pictureOf(card: Card?): Pair<RenderArtifact?, RenderArtifact?> {
        val result = card?.result ?: return ws.now.lastResult?.image to ws.now.lastResult?.tree
        val out = (result as? CardResult.Drawn)?.shot?.out
        return out?.image to out?.tree
    }

    companion object {
        fun assess(result: ActionResult): ActionAssessment = ActionPolicy.assess(result)

        fun ShowResult.renderAnswer(): RenderAnswer = RenderPolicy.latest(RenderPolicy.single(this))
    }
}
