package prevue.domain.policy

import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.Board
import prevue.domain.model.Card
import prevue.domain.model.CardResult
import prevue.domain.model.CompileResult
import prevue.domain.model.FailureKind
import prevue.domain.model.PreviewSpec
import prevue.domain.model.ReloadResult
import prevue.domain.model.RenderArtifact
import prevue.domain.model.RenderFact.NO
import prevue.domain.model.RenderFact.UNKNOWN
import prevue.domain.model.RenderFact.YES
import prevue.domain.model.RenderGoal
import prevue.domain.model.RenderOutput
import prevue.domain.model.RenderState
import prevue.domain.model.Settled
import prevue.domain.model.Shot
import prevue.domain.model.ShowResult
import prevue.domain.model.SkipReason
import prevue.domain.model.SourceFile
import prevue.domain.model.SourceId
import prevue.domain.model.StaleReason
import prevue.domain.model.Verbatim
import prevue.domain.model.WaitResult
import prevue.domain.model.WaitResult.TimedOut.Stage
import prevue.domain.model.WorkspaceState

class RenderPolicyTest {
    private val file = SourceFile(SourceId("A.kt"), "A.kt", "A", "app", true, true)
    private val spec = PreviewSpec("com.x.A", "A", emptyMap(), file.id, 0)
    private val shot = Shot(
        RenderOutput(true, spec, RenderArtifact("/A.png", "A.png"), null, 1, 1, 1, 1, "SUCCESS", null, null, false),
        null, 1, "agent", 1,
    )
    private val failed = shot.copy(out = shot.out.copy(ok = false, image = null, thumbnail = null, status = "ERROR", failure = FailureKind.DI))
    private val drawn = CardResult.Drawn(0, shot)
    private val writeFailed = CardResult.WriteFailed(0, Verbatim("write"))
    private val current = Card(spec).record(1, drawn)
    private val previous = Card(spec).record(0, drawn)
    private val broken = Card(spec).record(1, writeFailed)
    private val missing = Card(spec)
    private val resources = mapOf(StaleReasons.RESOURCES to StaleReasons.resources(Instant.EPOCH, listOf("icon.png"), file.id))
    private val shared = mapOf(StaleReasons.EXPECT_ACTUAL to StaleReasons.expectActual(Instant.EPOCH, listOf("Common.kt")))
    private val latest = RenderState(YES, YES)
    private val old = RenderState(YES, NO)
    private val uncertain = RenderState(YES, UNKNOWN)
    private val failure = RenderState(NO, UNKNOWN)
    private val unknown = RenderState(UNKNOWN, UNKNOWN)

    private fun board(vararg cards: Card) = Board(file, cards.toList(), focus = 0, gen = 1)

    private fun latestImage(state: RenderState) = RenderPolicy.achieved(RenderGoal.LATEST_IMAGE, actionSucceeded = true, state = state)

    @Test fun `한 장의 성공과 최신성을 구분하고 실패와 미시도를 이전 그림으로 세지 않는다`() {
        val cases = listOf(
            current to latest, previous to old, broken to failure, missing to unknown,
            Card(spec).record(0, writeFailed) to failure,
            Card(spec).record(1, CardResult.Drawn(0, failed)) to failure,
        )
        for ((card, expected) in cases) {
            val board = board(card)
            val result = RenderPolicy.board(board.view().cards, emptyMap())
            assertEquals(mapOf(0 to expected), result.cards)
            assertEquals(expected, result.overall)
            assertEquals(expected == latest, latestImage(result.overall))
            assertEquals(result, RenderPolicy.waited(WaitResult.BoardDone(board, 1, emptyMap(), false, false)))
        }
    }

    @Test fun `카드 캐시와 새 결과를 같은 기준으로 판정하고 쓰는 중과 건너뛴 카드는 미시도다`() {
        for ((result, expected) in listOf(
            drawn to latest, drawn.copy(cached = true) to latest, CardResult.Drawn(0, failed) to failure,
            writeFailed to failure, writeFailed.copy(cached = true) to failure,
            CardResult.Pending(0) to unknown, CardResult.Skipped(0, SkipReason.RELOAD) to unknown,
        )) {
            assertEquals(expected, RenderPolicy.card(result, emptyMap()).overall)
        }
    }

    @Test fun `리소스와 공유 코드의 영향을 모르면 원인을 남기고 확인된 이전 그림을 우선한다`() {
        for (stale in listOf(resources, shared, resources + shared)) {
            val result = RenderPolicy.board(board(current, current).view().cards, stale)
            assertEquals(stale, result.stale)
            assertEquals(mapOf(0 to uncertain, 1 to uncertain), result.cards)
            assertEquals(uncertain, result.overall)
            assertFalse(latestImage(result.overall))
            assertEquals(uncertain, RenderPolicy.card(drawn, stale).overall)
            val mixed = RenderPolicy.board(board(current, previous, broken).view().cards, stale)
            assertEquals(mapOf(0 to uncertain, 1 to old, 2 to failure), mixed.cards)
            assertEquals(RenderState(NO, NO), mixed.overall)
        }
    }

    @Test fun `즉시 결과와 정착 결과와 대기는 같은 저장 사유를 똑같이 판정한다`() {
        val notice = mapOf(StaleReasons.BUILD_FILES to StaleReasons.buildFiles(Instant.EPOCH, listOf("build.gradle")))
        for ((stale, expected) in listOf(notice to latest, emptyMap<String, StaleReason>() to latest, resources to uncertain, shared to uncertain)) {
            for (result in listOf(ShowResult(shot, stale), Settled(shot, stale, emptyMap()))) {
                val single = RenderPolicy.single(result)
                assertEquals(expected, single.overall)
                assertEquals(stale, single.stale)
                assertEquals(single, RenderPolicy.waited(WaitResult.Single(result, 1)))
                assertEquals(single.overall, RenderPolicy.board(board(current).view().cards, stale).overall)
            }
        }
        assertEquals(failure, RenderPolicy.single(ShowResult(failed, resources)).overall)
    }

    @Test fun `컴파일 실패와 빌드 대기 시간 초과에는 남은 보드가 있어도 이번 그림이 없다`() {
        val compile = CompileResult(false, "ERROR", "unresolved", 1, emptyList())
        val error = ReloadResult.CompileFailed(spec, compile, resources, 1, "save", null)
        val pending = mapOf(StaleReasons.BUILD to StaleReasons.outputsGone(Instant.EPOCH, listOf("A.class")))
        for (result in listOf(
            WaitResult.Single(null, 1), WaitResult.Single(error, 1), WaitResult.CompileFailed(error, 1, resources),
            WaitResult.TimedOut(Stage.COMPILE, 50, 1, emptyMap(), null),
            WaitResult.TimedOut(Stage.BOARD, 50, 1, pending, board(current).view(), buildPending = true),
            WaitResult.TimedOut(Stage.RECOMPILE, 50, 1, emptyMap(), board(current).view()),
        )) {
            val answer = RenderPolicy.waited(result)
            assertEquals(unknown, answer.overall)
            assertEquals(result.stale, answer.stale)
            assertFalse(latestImage(answer.overall))
        }
    }

    @Test fun `실패한 소스를 다시 저장하고 기다리다 시간이 끝나면 남아 있는 보드는 이번 그림이 아니다`() {
        val compile = CompileResult(false, "ERROR", "unresolved", 1, emptyList())
        val failed = ReloadResult.CompileFailed(spec, compile, emptyMap(), 1, "save", null, read = mapOf(file.id to 10L))
        val previous = board(current)
        val state = WorkspaceState(board = previous, lastCompileFailure = failed)
        val policy = AwaitPolicy(setOf(file.id), 50)
        val changed = mapOf(file.id to 12L)
        assertEquals(AwaitPolicy.Decision.Pending, policy.decide(state, changed, 10, AwaitPolicy.Observation.START))
        val late = policy.boardTimeout(state, changed, 50) as WaitResult.TimedOut
        assertEquals(previous.view(), late.board)
        val assessment = RenderPolicy.waited(late)
        assertEquals(unknown, assessment.overall)
        assertTrue(assessment.cards.isEmpty())
    }

    @Test fun `보드를 그리다 시간이 끝나면 이미 확인한 카드 판정과 원인을 보존한다`() {
        val partial = board(current, previous, broken, missing).view()
        val answer = RenderPolicy.waited(WaitResult.TimedOut(Stage.BOARD, 50, 1, resources, partial))
        assertEquals(RenderPolicy.board(partial.cards, resources), answer)
        assertEquals(mapOf(0 to uncertain, 1 to old, 2 to failure, 3 to unknown), answer.cards)
        assertEquals(RenderState(NO, NO), answer.overall)
    }

    @Test fun `보드 두 속성을 독립적으로 집계하고 빈 보드는 성공하지 않는다`() {
        for ((cards, expected) in listOf(
            board() to unknown, board(current, current) to latest, board(current, missing) to unknown,
            board(current, previous) to old, board(current, broken) to failure, board(broken, missing) to failure,
            board(previous, missing) to RenderState(UNKNOWN, NO),
        )) {
            val result = RenderPolicy.board(cards.view().cards, emptyMap())
            assertEquals(expected, result.overall)
            assertEquals(expected == latest, latestImage(result.overall))
        }
    }

    @Test fun `최신 그림과 이전 그림과 실패가 섞이면 여섯 순열 모두 두 속성이 거짓이다`() {
        val cards = board(current, previous, broken).view().cards
        for (first in cards) {
            val rest = cards - first
            for (order in listOf(rest, rest.reversed())) {
                val result = RenderPolicy.board(listOf(first) + order, emptyMap())
                assertEquals(mapOf(0 to latest, 1 to old, 2 to failure), result.cards)
                assertEquals(RenderState(NO, NO), result.overall)
            }
        }
    }

    @Test fun `입력만 요청하면 그림이 필요 없고 조작 실패는 최신 그림으로 만회할 수 없다`() {
        assertTrue(RenderPolicy.achieved(RenderGoal.INPUT_ONLY, true, unknown))
        assertFalse(RenderPolicy.achieved(RenderGoal.INPUT_ONLY, false, latest))
        assertFalse(RenderPolicy.achieved(RenderGoal.LATEST_IMAGE, false, latest))
    }
}
