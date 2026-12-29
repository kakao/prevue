package prevue.domain.policy

import prevue.domain.model.Board
import prevue.domain.model.SourceId
import prevue.domain.model.VacantTab
import prevue.domain.model.WaitResult
import prevue.domain.model.WatchedId
import prevue.domain.model.WorkspaceState

class AwaitPolicy(private val wanted: Set<SourceId>, val timeoutMs: Long) {
    fun compiled(state: WorkspaceState, mtimes: Map<WatchedId, Long>, requestedAtMs: Long): Boolean =
        mtimes.all { (id, mtime) -> compiled(mtime, state.compiledMtime[id], state.openedAtMs, requestedAtMs) }

    fun failureSources(state: WorkspaceState): Set<SourceId> =
        applicableFailure(state)?.sources.orEmpty()

    private fun applicableFailure(state: WorkspaceState) = state.lastCompileFailure?.takeIf { failed ->
        state.lastCompileFailureAtMs > state.openedAtMs || wanted.any { it in failed.sources }
    }

    sealed interface Decision {
        data object Pending : Decision
        data class Answer(val result: WaitResult) : Decision
    }

    enum class Observation { START, CHANGE }

    fun decide(state: WorkspaceState, modified: Map<SourceId, Long?>, waitedMs: Long, observation: Observation): Decision {
        val failure = failure(state, modified)
        val expired = waitedMs >= timeoutMs
        val blocked = state.buildPending || failure == Failure.SUPERSEDED
        if (observation == Observation.START || !expired) {
            if (failure == Failure.STANDS) {
                return Decision.Answer(WaitResult.CompileFailed(checkNotNull(state.lastCompileFailure), waitedMs, state.stale))
            }
            if (observation == Observation.START || !blocked) checkVacancy(state)
        }
        if (expired) return Decision.Answer(atDeadline(state, failure, waitedMs))
        if (blocked) return Decision.Pending

        return drawn(state, waitedMs)
    }

    private fun drawn(state: WorkspaceState, waitedMs: Long): Decision {
        val board = state.board ?: return Decision.Answer(WaitResult.Single(state.lastResult, waitedMs))
        val round = BoardRound(board, state.asidesEnded())
        if (!round.complete && !round.asidesEnded) return Decision.Pending
        return Decision.Answer(round.result(state, waitedMs))
    }

    private fun failure(state: WorkspaceState, modified: Map<SourceId, Long?>) =
        applicableFailure(state)?.let { failure(it.read, modified) } ?: Failure.NONE

    fun boardTimeout(state: WorkspaceState, modified: Map<SourceId, Long?>, waitedMs: Long): WaitResult =
        atDeadline(state, failure(state, modified), waitedMs)

    private fun atDeadline(state: WorkspaceState, failure: Failure, waitedMs: Long): WaitResult {
        val board = state.board
        if (board != null && state.interactive && !state.buildPending && failure == Failure.NONE) {
            return BoardRound(board, state.asidesEnded()).result(state, waitedMs)
        }
        return timedOut(state, waitedMs, Timeout.BOARD)
    }

    private class BoardRound(val board: Board, val asidesEnded: Boolean) {
        val complete = board.cards.all { it.fresh(board.gen) }

        fun result(state: WorkspaceState, waitedMs: Long) = WaitResult.BoardDone(
            board.file, board.gen, complete, waitedMs, state.stale, board.cards.mapIndexed { index, card -> card.view(index, board.gen) },
            interactiveCard = board.focus.takeIf { state.interactive }, asidesEnded = asidesEnded,
        )
    }

    private fun checkVacancy(state: WorkspaceState) {
        if (state.board != null) return
        val tab = state.activeTabOrNull()?.takeIf { it.vacant != null && it.file.id in wanted } ?: return
        state.stale[StaleReasons.COMPILE]?.let { error("${it.what.text} — ${it.message?.text.orEmpty()}") }
        throw VacantTab(tab)
    }

    fun compileTimeout(state: WorkspaceState, waitedMs: Long): WaitResult.TimedOut = timedOut(state, waitedMs, Timeout.COMPILE)

    private enum class Timeout { COMPILE, BOARD }

    private fun timedOut(state: WorkspaceState, waitedMs: Long, timeout: Timeout): WaitResult.TimedOut {
        val message = when {
            state.buildPending ->
                "${timeoutMs}ms 동안 빌드 산출물 갱신을 기다렸다 — 빌드가 끝났는지 확인하고 wait를 다시 호출한다. 계속되면 stale.build의 message · remedy를 확인한다"
            timeout == Timeout.COMPILE -> "${timeoutMs}ms 안에 컴파일이 이 저장을 읽지 않았다 — 저장이 감시에 안 잡혔으면 reload 한다"
            else -> "${timeoutMs}ms 안에 보드를 다 그리지 못했다"
        }
        val board = state.board?.takeIf { timeout == Timeout.BOARD || state.buildPending }
        return WaitResult.TimedOut(message, waitedMs, state.stale, board?.view())
    }

    enum class Failure { NONE, STANDS, SUPERSEDED }

    companion object {
        fun compiled(mtime: Long, compiled: Pair<Long, Long>?, openedAtMs: Long, requestedAtMs: Long): Boolean {
            val (seen, at) = compiled ?: return mtime <= openedAtMs
            return seen == mtime || (seen > mtime && at >= requestedAtMs)
        }

        fun shows(mtime: Long, seen: Long?, openedAtMs: Long): Boolean = seen == mtime || mtime <= openedAtMs

        fun failure(read: Map<SourceId, Long>, modified: Map<SourceId, Long?>): Failure {
            val remaining = read.keys.filter { modified[it] != null }
            return when {
                read.isNotEmpty() && remaining.isEmpty() -> Failure.NONE
                remaining.all { modified[it] == read[it] } -> Failure.STANDS
                else -> Failure.SUPERSEDED
            }
        }
    }
}
