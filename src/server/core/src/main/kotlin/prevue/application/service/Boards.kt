package prevue.application.service

import prevue.application.lang.MonotonicClock
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.yield
import prevue.application.domain.model.Board
import prevue.application.domain.model.BoardFill
import prevue.application.domain.model.CardResult
import prevue.application.domain.model.FocusResult
import prevue.application.domain.model.EdgeToEdge
import prevue.application.domain.model.ScreenSize
import prevue.application.domain.model.SystemUi
import prevue.application.domain.model.ShowResult
import prevue.application.domain.model.SkipReason
import prevue.application.domain.model.phrase
import prevue.application.domain.rule.CardPolicy
import prevue.application.domain.rule.CardPolicy.Decision

@SingleIn(AppScope::class)
@Inject
class Boards(
    private val monotonic: MonotonicClock,
    private val ws: Workspace,
    private val engine: Engine,
    private val live: LiveShot,
    private val callers: StaleCallers,
    private val liveService: Live,
    private val scope: CoroutineScope,
) {
    private class Filled(val drawn: Int, val renderNs: Long)

    private val filling = MutableStateFlow(0)

    fun fill(by: String, since: Long? = null) {
        val b = ws.now.board ?: return
        val t0 = monotonic.nowNs()
        filling.update { it + 1 }
        scope.launch {
            val filled = drawStale(b, by) ?: return@launch
            engine.awaitWrites()
            val ms = monotonic.elapsedMs(t0)
            println("[prevue] 보드 ${b.cards.size}장 채움(새로 ${filled.drawn}장) ${ms}ms(렌더 ${filled.renderNs / 1_000_000}ms) gen=${b.gen}")
            if (since != null && sameRound(b) != null)
                ws.recordFill(BoardFill(since, ws.nowMs() - since, b.cards.size))
        }.invokeOnCompletion { filling.update { it - 1 } }
    }

    suspend fun awaitFills() { filling.first { it == 0 } }

    private suspend fun drawStale(b: Board, by: String): Filled? {
        var drawn = 0
        var renderNs = 0L
        var i = 0
        while (i < b.cards.size) {
            val now = sameRound(b)?.takeUnless { ws.now.interactive } ?: return null
            val idx = i++
            if (now.cards[idx].fresh(b.gen)) continue
            val tc = monotonic.nowNs()
            val r = try { drawCard(idx, false, by, await = false) } catch (e: CancellationException) { throw e }
                    catch (e: Throwable) { System.err.println("[prevue] 보드 카드 $idx 그리기 실패: $e"); null }
            renderNs += monotonic.nowNs() - tc
            if (r is CardResult.Skipped && r.reason == SkipReason.RELOAD) { i = idx; yield(); continue }
            if (r !is CardResult.Skipped) drawn++
        }
        return Filled(drawn, renderNs)
    }

    private fun sameRound(b: Board): Board? = ws.now.board?.takeIf { it.epoch == b.epoch && it.gen == b.gen }

    suspend fun drawCard(index: Int, force: Boolean, by: String, await: Boolean = true): CardResult {
        val pending: Deferred<CardResult> = ws.exclusive { ed ->
            val b = requireNotNull(ws.now.board) { "보드가 없다 — 파일 경로로 show 한다" }
            require(index in b.cards.indices) { "카드 $index 없음 — ${b.cards.size}장" }
            startCard(ed, b, index, force, by)
        }
        if (await || pending.isCompleted) return pending.await()
        return CardResult.Pending(index)
    }

    internal suspend fun startNextAside(ed: WorkspaceEditor, from: Int, by: String): Int? {
        val b = ws.now.board ?: return null
        val idx = (from until b.cards.size).firstOrNull { it != b.focus && !b.cards[it].fresh(b.gen) && b.cards[it].writing(b.gen) == null }
            ?: return null
        val t = monotonic.nowNs()
        startCard(ed, b, idx, force = false, by)
        println("[prevue] 조작 중 카드 $idx 옆 그림 ${monotonic.elapsedMs(t)}ms gen=${b.gen}")
        return idx
    }

    private suspend fun startCard(ed: WorkspaceEditor, b: Board, index: Int, force: Boolean, by: String): Deferred<CardResult> {
        val c = b.cards[index]
        val gen = b.gen
        return when (val d = CardPolicy.decide(c.fresh(gen), c.writing(gen) != null, index == b.focus, force, ws.now.interactive, ws.reloadPending)) {
            Decision.Fresh -> CompletableDeferred(when (val r = c.result!!) {
                is CardResult.Drawn -> r.copy(index = index, cached = true)
                is CardResult.WriteFailed -> r.copy(index = index, cached = true)
                else -> r
            })
            Decision.Writing -> c.writing(gen)!!
            is Decision.Skip -> CompletableDeferred(CardResult.Skipped(index, d.reason))
            Decision.Draw -> draw(ed, b, index, aside = false, by)
            Decision.Aside -> draw(ed, b, index, aside = true, by)
        }
    }

    private suspend fun draw(ed: WorkspaceEditor, b: Board, index: Int, aside: Boolean, by: String): Deferred<CardResult> {
        val c = b.cards[index]
        val gen = b.gen
        val t = monotonic.nowNs()
        val pending = if (aside) engine.showAside(c.spec, tree = true)
                  else callers.repair(ed, engine.show(c.spec, ws.now.interactive), c.spec, emptyList())
        if (aside && callers.ours(pending.out)) {
            ed.updateBoard(b.epoch) { it.forget(listOf(index)) }
            return CompletableDeferred(CardResult.Skipped(index, SkipReason.INTERACTIVE))
        }
        live.dumpOutdated(ed, pending.out)
        val done = CompletableDeferred<CardResult>()
        ed.update { s ->
            s.copy(current = if (aside) s.current else c.spec, board = s.board?.takeIf { it.epoch == b.epoch }?.begin(index, gen, done) ?: s.board)
        }
        scope.launch {
            val r = try { CardResult.Drawn(index, live.shot(pending, null, t, by)) }
                    catch (e: CancellationException) { done.cancel(e); throw e }
                    catch (e: Exception) { CardResult.WriteFailed(index, phrase("render.writeFailed", "why" to e)) }
            ws.recordCard(b.epoch, index, gen, r)
            done.complete(r)
        }
        return done
    }

    suspend fun focus(
        index: Int, by: String, size: ScreenSize? = null, systemUi: SystemUi? = null, edgeToEdge: EdgeToEdge? = null,
    ): FocusResult.On = ws.exclusive { ed ->
        val b = ws.now.board
        val adjusts = size != null || systemUi != null || edgeToEdge != null
        val shown = if (adjusts && b != null && ws.now.interactive && b.focus == index) overridden(ed, by, size, systemUi, edgeToEdge)
                    else focusOn(ed, index, by, size, systemUi, edgeToEdge)
        FocusResult.On(index, shown, ws.now.shownSize())
    }

    suspend fun exitInteractive(index: Int, by: String): FocusResult.Off = ws.exclusive { ed -> focusOff(ed, index, by) }

    private suspend fun overridden(ed: WorkspaceEditor, by: String, size: ScreenSize?, systemUi: SystemUi?, edgeToEdge: EdgeToEdge?): ShowResult =
        liveService.overrideWithin(ed, by, size, systemUi, edgeToEdge) ?: ws.now.lastShown as? ShowResult ?: live.show(ed, ws.now.board!!.focusCard.spec, by)

    suspend fun exitInteractiveCurrent(by: String): Unit = ws.exclusive { ed -> leave(ed, by) }

    internal suspend fun leave(ed: WorkspaceEditor, by: String) {
        val b = ws.now.board ?: return
        focusOff(ed, b.focus, by)
    }

    private suspend fun focusOn(
        ed: WorkspaceEditor, index: Int, by: String, size: ScreenSize?, systemUi: SystemUi?, edgeToEdge: EdgeToEdge?,
    ): ShowResult {
        val b = boardWith(index)
        val quiet = size == null && systemUi == null && edgeToEdge == null && b.cards[index].hasImage(b.gen)
        ed.update { it.focusInteractive(index, size, systemUi, edgeToEdge) }
        return live.show(ed, b.cards[index].spec, by, LiveShot.Draw(attach = true, quiet = quiet))
    }

    private suspend fun focusOff(ed: WorkspaceEditor, index: Int, by: String): FocusResult.Off {
        val b = boardWith(index)
        ed.update { s -> s.copy(board = s.board?.focusOn(index)).withoutInteractive() }
        live.fresh(ed, b.cards[index].spec, by)?.let { live.recordFocus(ed, it) }
        fill(by)
        return FocusResult.Off(index)
    }

    private fun boardWith(index: Int): Board {
        val b = requireNotNull(ws.now.board) { "보드가 없다 — 파일 경로로 show 한다" }
        require(index in b.cards.indices) { "카드 $index 없음 — ${b.cards.size}장" }
        return b
    }
}
