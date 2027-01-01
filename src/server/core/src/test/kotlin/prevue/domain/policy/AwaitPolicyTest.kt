package prevue.domain.policy

import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import prevue.domain.model.Board
import prevue.domain.model.CardResult
import prevue.domain.model.CompileResult
import prevue.domain.model.PreviewSpec
import prevue.domain.model.ReloadResult
import prevue.domain.model.ResourceId
import prevue.domain.model.SourceFile
import prevue.domain.model.SourceId
import prevue.domain.model.Tab
import prevue.domain.model.Vacancy
import prevue.domain.model.VacantTab
import prevue.domain.model.Verbatim
import prevue.domain.model.WaitResult
import prevue.domain.model.WaitResult.TimedOut.Stage
import prevue.domain.model.WorkspaceState
import prevue.domain.policy.AwaitPolicy.Decision
import prevue.domain.policy.AwaitPolicy.Failure
import prevue.domain.policy.AwaitPolicy.Observation

class AwaitPolicyTest {
    @Test fun `연 뒤로 안 바뀐 파일은 연 그림이고 뒤로 간 mtime은 요청 뒤의 컴파일만 믿는다`() {
        assertTrue(AwaitPolicy.compiled(mtime = 100, compiled = null, openedAtMs = 200, requestedAtMs = 300))
        assertFalse(AwaitPolicy.compiled(mtime = 300, compiled = null, openedAtMs = 200, requestedAtMs = 300))
        assertTrue(AwaitPolicy.compiled(mtime = 40, compiled = 40L to 10L, openedAtMs = 0, requestedAtMs = 500))
        assertFalse(AwaitPolicy.compiled(mtime = 40, compiled = 50L to 10L, openedAtMs = 0, requestedAtMs = 500))
        assertTrue(AwaitPolicy.compiled(mtime = 40, compiled = 60L to 600L, openedAtMs = 0, requestedAtMs = 500))
    }

    @Test fun `실패는 그 컴파일이 읽은 파일이 그대로일 때만 지금의 실패다`() {
        val card = SourceId("/a.kt")
        val theme = SourceId("/b.kt")
        val read = mapOf(card to 100L, theme to 200L)
        assertEquals(Failure.STANDS, AwaitPolicy.failure(read, read))
        assertEquals(Failure.SUPERSEDED, AwaitPolicy.failure(read, mapOf(card to 101L, theme to 200L)))
        assertEquals(Failure.SUPERSEDED, AwaitPolicy.failure(read, mapOf(card to 40L, theme to 200L)))
        assertEquals(Failure.STANDS, AwaitPolicy.failure(read, mapOf(card to 100L)))
        assertEquals(Failure.NONE, AwaitPolicy.failure(read, mapOf(card to null, theme to null)))
    }

    @Test fun `그림은 컴파일이 읽은 mtime 이거나 연 뒤로 안 바뀐 파일의 내용이다`() {
        assertTrue(AwaitPolicy.shows(mtime = 100, seen = null, openedAtMs = 200))
        assertFalse(AwaitPolicy.shows(mtime = 300, seen = null, openedAtMs = 200))
        assertTrue(AwaitPolicy.shows(mtime = 300, seen = 300, openedAtMs = 200))
        assertFalse(AwaitPolicy.shows(mtime = 300, seen = 250, openedAtMs = 200))
    }

    private val source = SourceId("/Cards.kt")
    private val file = SourceFile(source, "Cards.kt", "Cards", ":app", hosted = true, kotlin = true)
    private val preview = PreviewSpec("demo.Card", "Card", emptyMap(), source, 0)
    private val board = Board.open(file, listOf(preview), 0)
    private val policy = AwaitPolicy(setOf(source), timeoutMs = 50)
    private val building = mapOf(StaleReasons.BUILD to StaleReasons.buildPending(Instant.EPOCH, emptyList(), own = true))

    @Test fun `소스와 리소스는 구성별로 모두 컴파일돼야 한다`() {
        val base = ResourceId("/text.xml", "values")
        val translated = ResourceId(base.location, "values-ko")
        val targets = mapOf(source to 10L, base to 20L, translated to 20L)
        val state = WorkspaceState(compiledMtime = mapOf(source to (10L to 5L), base to (20L to 5L)))
        assertFalse(policy.compiled(state, targets, 5))
        assertTrue(policy.compiled(state.copy(compiledMtime = state.compiledMtime + (translated to (20L to 5L))), targets, 5))
    }

    private fun change(state: WorkspaceState, waitedMs: Long, modified: Map<SourceId, Long?> = emptyMap()) =
        policy.decide(state, modified, waitedMs, Observation.CHANGE)

    private fun answer(state: WorkspaceState, waitedMs: Long, modified: Map<SourceId, Long?> = emptyMap()) =
        (change(state, waitedMs, modified) as Decision.Answer).result

    private fun late(result: WaitResult): Pair<Stage, Boolean> {
        val timedOut = result as WaitResult.TimedOut
        assertEquals(50L, timedOut.limitMs)
        return timedOut.stage to timedOut.buildPending
    }

    @Test fun `이번 회차 결과는 실패도 완료로 세고 다음 회차는 새로 기다린다`() {
        val recorded = board.record(0, 0, CardResult.WriteFailed(0, Verbatim("error")))
        val state = WorkspaceState(board = recorded)
        val done = answer(state, 10) as WaitResult.BoardDone
        assertTrue(done.complete)
        assertEquals(listOf(false), done.cards.map { it.ok })
        val next = state.copy(board = recorded.advance())
        assertEquals(Decision.Pending, change(next, 49))
        assertEquals(Stage.BOARD to false, late(answer(next, 50)))
        assertEquals(Stage.COMPILE to false, late(policy.compileTimeout(next, 50)))
        assertNull(policy.compileTimeout(next, 50).board)
    }

    @Test fun `옆 채우기가 끝났거나 시간이 다 되면 부분 결과를 주고 빌드 중에는 시간 초과로 답한다`() {
        val state = WorkspaceState(board = board, interactive = true)
        assertEquals(Decision.Pending, change(state, 49))
        val partial = answer(state, 50) as WaitResult.BoardDone
        assertFalse(partial.complete)
        assertFalse(partial.asidesEnded)
        val ended = state.copy(asidesEndedAt = state.asideRound())
        assertTrue((answer(ended, 10) as WaitResult.BoardDone).asidesEnded)
        assertEquals(Decision.Pending, change(ended.copy(board = board.advance()), 10))
        val pending = ended.copy(stale = building)
        assertEquals(Decision.Pending, change(pending, 10))
        assertEquals(Stage.BOARD to true, late(answer(pending, 50)))
        assertEquals(Stage.COMPILE to true, late(policy.compileTimeout(pending, 50)))
        assertEquals(board.view(), policy.compileTimeout(pending, 50).board)
    }

    @Test fun `보드를 연 뒤의 공용 파일 실패는 빌드 중에도 답하고 수정 뒤에는 옛 그림을 주지 않는다`() {
        val shared = SourceId("/Theme.kt")
        val read = mapOf(shared to 10L)
        val failed = ReloadResult.CompileFailed(preview, CompileResult(false, "error", "", 0, emptyList()), emptyMap(), 0, "watch", null, read = read)
        val state = WorkspaceState(lastCompileFailure = failed, openedAtMs = 10, lastCompileFailureAtMs = 10)
        assertTrue(policy.failureSources(state).isEmpty())
        assertTrue(answer(state, 1) is WaitResult.Single)
        val after = state.copy(lastCompileFailureAtMs = 11)
        assertEquals(read.keys, policy.failureSources(after))
        assertTrue(answer(after.copy(stale = building), 1, read) is WaitResult.CompileFailed)
        assertEquals(Stage.RECOMPILE to false, late(policy.boardTimeout(after, read, 50)))
        val changed = mapOf(shared to 12L)
        assertEquals(Decision.Pending, change(after, 1, changed))
        assertEquals(Stage.RECOMPILE to false, late(answer(after.copy(board = board, interactive = true), 50, changed)))
    }

    @Test fun `처음부터 빈 탭이면 알리고 빌드 도중 비면 복구나 마감까지 기다린다`() {
        val tab = Tab("card", file, emptyMap(), null, seenAtMs = 1, vacant = Vacancy.DELETED)
        val vacant = WorkspaceState(stale = building).withTab(tab)
        assertThrows<VacantTab> { policy.decide(vacant, emptyMap(), 0, Observation.START) }
        assertEquals(Decision.Pending, change(vacant, 10))
        assertThrows<VacantTab> { change(vacant.copy(stale = emptyMap()), 20) }
        assertEquals(Stage.BOARD to true, late(policy.boardTimeout(vacant, emptyMap(), 50)))
    }
}
