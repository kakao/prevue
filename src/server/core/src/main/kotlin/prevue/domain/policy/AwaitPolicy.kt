package prevue.domain.policy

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

    fun result(state: WorkspaceState, modified: Map<SourceId, Long?>, waitedMs: Long, timerFired: Boolean = false): WaitResult? {
        val expired = timerFired || waitedMs >= timeoutMs
        val failed = applicableFailure(state)
        val failure = failed?.let { failure(it.read, modified) } ?: Failure.NONE
        if (failed != null && failure == Failure.STANDS) return WaitResult.CompileFailed(failed, waitedMs, state.stale)

        if (state.board == null) checkVacancy(state)
        if (state.buildPending || failure == Failure.SUPERSEDED) return if (expired) boardTimeout(state, waitedMs) else null
        return drawn(state, waitedMs, expired)
    }

    private fun drawn(state: WorkspaceState, waitedMs: Long, expired: Boolean): WaitResult? {
        if (expired && (state.board == null || !state.interactive)) return boardTimeout(state, waitedMs)
        val board = state.board ?: return WaitResult.Single(state.lastResult, waitedMs)

        val complete = board.cards.all { it.fresh(board.gen) }
        val asidesEnded = state.asidesEnded()
        if (!complete && !asidesEnded && !expired) return null
        return WaitResult.BoardDone(
            board.file, board.gen, complete, waitedMs, state.stale, board.cards.mapIndexed { index, card -> card.view(index, board.gen) },
            interactiveCard = board.focus.takeIf { state.interactive }, asidesEnded = asidesEnded,
        )
    }

    private fun checkVacancy(state: WorkspaceState) {
        val tab = state.activeTabOrNull()?.takeIf { it.vacant != null && it.file.id in wanted } ?: return
        state.stale[StaleReasons.COMPILE]?.let { error("${it.what.text} — ${it.message?.text.orEmpty()}") }
        throw VacantTab(tab)
    }

    fun compileTimeout(state: WorkspaceState, waitedMs: Long): WaitResult.TimedOut =
        timedOut(state, waitedMs, "컴파일이 이 저장을 읽지 않았다 — 저장이 감시에 안 잡혔으면 reload 한다", includeBoard = false)

    private fun boardTimeout(state: WorkspaceState, waitedMs: Long) =
        timedOut(state, waitedMs, "보드를 다 그리지 못했다", includeBoard = true)

    private fun timedOut(state: WorkspaceState, waitedMs: Long, why: String, includeBoard: Boolean): WaitResult.TimedOut {
        val message = if (state.buildPending)
            "${timeoutMs}ms 동안 빌드 산출물 갱신을 기다렸다 — 빌드가 끝났는지 확인하고 wait를 다시 호출한다. 계속되면 stale.build의 message · remedy를 확인한다"
        else "${timeoutMs}ms 안에 $why"
        return WaitResult.TimedOut(message, waitedMs, state.stale, state.board?.takeIf { includeBoard || state.buildPending }?.view())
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
