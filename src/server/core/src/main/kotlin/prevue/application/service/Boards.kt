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
    private val writes: CardWrites,
) {
    private class Filled(val drawn: Int, val renderNs: Long)

    private val filling = MutableStateFlow(0)

    fun fill(by: String, since: Long? = null) {
        val board = ws.now.board ?: return
        val t0 = monotonic.nowNs()
        filling.update { it + 1 }
        scope.launch {
            val filled = drawStale(board, by) ?: return@launch
            engine.awaitWrites()
            val ms = monotonic.elapsedMs(t0)
            println("[prevue] 보드 ${board.cards.size}장 채움(새로 ${filled.drawn}장) ${ms}ms(렌더 ${filled.renderNs / 1_000_000}ms) gen=${board.gen}")
            if (since != null && sameRound(board) != null)
                ws.recordFill(BoardFill(since, ws.nowMs() - since, board.cards.size))
        }.invokeOnCompletion { filling.update { it - 1 } }
    }

    suspend fun awaitFills() { filling.first { it == 0 } }

    private suspend fun drawStale(board: Board, by: String): Filled? {
        var drawn = 0
        var renderNs = 0L
        var i = 0
        while (i < board.cards.size) {
            val now = sameRound(board)?.takeUnless { ws.now.interactive } ?: return null
            val index = i++
            if (now.cards[index].fresh(board.gen)) continue
            val tc = monotonic.nowNs()
            val result = try { drawCard(index, false, by, await = false) } catch (e: CancellationException) { throw e }
                    catch (e: Throwable) { System.err.println("[prevue] 보드 카드 $index 그리기 실패: $e"); null }
            renderNs += monotonic.nowNs() - tc
            if (result is CardResult.Skipped && result.reason == SkipReason.RELOAD) { i = index; yield(); continue }
            if (result !is CardResult.Skipped) drawn++
        }
        return Filled(drawn, renderNs)
    }

    private fun sameRound(board: Board): Board? = ws.now.board?.takeIf { it.epoch == board.epoch && it.gen == board.gen }

    suspend fun drawCard(index: Int, force: Boolean, by: String, await: Boolean = true): CardResult {
        val pending: Deferred<CardResult> = ws.exclusive { ed ->
            val board = requireNotNull(ws.now.board) { "보드가 없다 — 파일 경로로 show 한다" }
            require(index in board.cards.indices) { "카드 $index 없음 — ${board.cards.size}장" }
            startCard(ed, board, index, force, by)
        }
        if (await || pending.isCompleted) return pending.await()
        return CardResult.Pending(index)
    }

    internal suspend fun startNextAside(ed: WorkspaceEditor, from: Int, by: String): Int? {
        val board = ws.now.board ?: return null
        val index = (from until board.cards.size).firstOrNull { it != board.focus && !board.cards[it].fresh(board.gen) && board.cards[it].writing(board.gen) == null }
            ?: return null
        val startedNs = monotonic.nowNs()
        startCard(ed, board, index, force = false, by)
        println("[prevue] 조작 중 카드 $index 옆 그림 ${monotonic.elapsedMs(startedNs)}ms gen=${board.gen}")
        return index
    }

    private suspend fun startCard(ed: WorkspaceEditor, board: Board, index: Int, force: Boolean, by: String): Deferred<CardResult> {
        val gen = board.gen
        val running = board.cards[index].writing(gen)?.let(writes::running)
        val card = if (running == null) boardWith(index).cards[index] else board.cards[index]
        return when (val decision = CardPolicy.decide(card.fresh(gen), running != null, index == board.focus, force, ws.now.interactive, ws.reloadPending)) {
            Decision.Fresh -> CompletableDeferred(when (val result = card.result!!) {
                is CardResult.Drawn -> result.copy(index = index, cached = true)
                is CardResult.WriteFailed -> result.copy(index = index, cached = true)
                else -> result
            })
            Decision.Writing -> running!!
            is Decision.Skip -> CompletableDeferred(CardResult.Skipped(index, decision.reason))
            Decision.Draw -> draw(ed, board, index, aside = false, by)
            Decision.Aside -> draw(ed, board, index, aside = true, by)
        }
    }

    private suspend fun draw(ed: WorkspaceEditor, board: Board, index: Int, aside: Boolean, by: String): Deferred<CardResult> {
        val card = board.cards[index]
        val startedNs = monotonic.nowNs()
        val out = if (aside) engine.showAside(card.spec, tree = true)
                  else callers.repair(ed, engine.show(card.spec, ws.now.interactive), card.spec, emptyList())
        if (aside && callers.ours(out)) {
            ed.updateBoard(board.epoch) { it.forget(listOf(index)) }
            return CompletableDeferred(CardResult.Skipped(index, SkipReason.INTERACTIVE))
        }
        live.dumpOutdated(ed, out)
        return writes.start(ed, board, index, current = card.spec.takeUnless { aside }) {
            try { CardResult.Drawn(index, live.shot(out, null, startedNs, by)) }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { CardResult.WriteFailed(index, phrase("render.writeFailed", "why" to e)) }
        }
    }

    suspend fun focus(
        index: Int, by: String, size: ScreenSize? = null, systemUi: SystemUi? = null, edgeToEdge: EdgeToEdge? = null,
    ): FocusResult.On = ws.exclusive { ed ->
        val board = ws.now.board
        val adjusts = size != null || systemUi != null || edgeToEdge != null
        val shown = if (adjusts && board != null && ws.now.interactive && board.focus == index) overridden(ed, by, size, systemUi, edgeToEdge)
                    else focusOn(ed, index, by, size, systemUi, edgeToEdge)
        FocusResult.On(index, shown, ws.now.shownSize())
    }

    suspend fun exitInteractive(index: Int, by: String): FocusResult.Off = ws.exclusive { ed -> focusOff(ed, index, by) }

    private suspend fun overridden(ed: WorkspaceEditor, by: String, size: ScreenSize?, systemUi: SystemUi?, edgeToEdge: EdgeToEdge?): ShowResult =
        liveService.overrideWithin(ed, by, size, systemUi, edgeToEdge) ?: ws.now.lastShown as? ShowResult ?: live.show(ed, ws.now.board!!.focusCard.spec, by)

    suspend fun exitInteractiveCurrent(by: String): Unit = ws.exclusive { ed -> leave(ed, by) }

    internal suspend fun leave(ed: WorkspaceEditor, by: String) {
        val board = ws.now.board ?: return
        focusOff(ed, board.focus, by)
    }

    private suspend fun focusOn(
        ed: WorkspaceEditor, index: Int, by: String, size: ScreenSize?, systemUi: SystemUi?, edgeToEdge: EdgeToEdge?,
    ): ShowResult {
        val board = boardWith(index)
        val quiet = size == null && systemUi == null && edgeToEdge == null && board.cards[index].hasImage(board.gen)
        ed.update { it.focusInteractive(index, size, systemUi, edgeToEdge) }
        return live.show(ed, board.cards[index].spec, by, LiveShot.Draw(attach = true, quiet = quiet))
    }

    private suspend fun focusOff(ed: WorkspaceEditor, index: Int, by: String): FocusResult.Off {
        val board = boardWith(index)
        ed.update { state -> state.copy(board = state.board?.focusOn(index)).withoutInteractive() }
        live.fresh(ed, board.cards[index].spec, by)?.let { live.recordFocus(ed, it) }
        fill(by)
        return FocusResult.Off(index)
    }

    private fun boardWith(index: Int): Board {
        val board = requireNotNull(ws.now.board) { "보드가 없다 — 파일 경로로 show 한다" }
        require(index in board.cards.indices) { "카드 $index 없음 — ${board.cards.size}장" }
        return board
    }
}
