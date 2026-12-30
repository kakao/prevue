package prevue.application.service

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.future.future
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.WaitResult
import prevue.common.Clock
import prevue.server.fake.Fixture
import prevue.server.fake.TestGraph
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.awaitState

class AsideWaitTest {
    private val fx = Fixture()

    @AfterEach fun down() = fx.close()

    private fun interactive(quietMs: Long): TestGraph = fx.graph(Clock(System::currentTimeMillis), quietMs = quietMs).also {
        runBlocking { it.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        it.workspace.awaitBoardFilled()
        runBlocking { it.boards.focus(0, by = "test") }
    }

    private fun TestGraph.save() = runBlocking { hotReload.applySave(listOf(fx.file.path), "test") }

    private fun TestGraph.waiting(timeoutMs: Long) =
        fx.scope.future(start = CoroutineStart.UNDISPATCHED) { renderWait.awaitRender(listOf(fx.file.path), timeoutMs) }

    private fun TestGraph.waited(timeoutMs: Long) = waiting(timeoutMs).get(10, TimeUnit.SECONDS) as WaitResult.BoardDone

    private fun TestGraph.stale() = workspace.now.board!!.let { board -> board.cards.indices.filterNot { board.cards[it].hasResultFor(board.gen) } }

    @Test fun `조작 중 저장하면 옆 카드가 다 그려진 뒤에 한 번에 답한다`() {
        val uc = interactive(quietMs = 0)
        val gate = CountDownLatch(1)
        fx.renderer.asideGate = gate
        uc.save()
        val waiting = uc.waiting(9_000)
        assertTrue(uc.stale().isNotEmpty())
        assertFalse(waiting.isDone, "옆 카드를 그리기 전에 답했다")

        fx.renderer.asideGate = null
        gate.countDown()
        val answer = waiting.get(10, TimeUnit.SECONDS) as WaitResult.BoardDone
        assertTrue(answer.complete)
        assertEquals(0, answer.interactiveCard)
        assertTrue(uc.workspace.now.interactive)
    }

    @Test fun `입력이 이어져 못 그리면 제한 시간에 덜 그렸다고 답하고 시간 초과 오류로 답하지 않는다`() {
        val uc = interactive(quietMs = 60_000)
        uc.save()
        val answer = uc.waited(200)
        assertFalse(answer.complete)
        assertFalse(answer.asidesEnded)
        assertTrue(answer.cards.all { it.ok == true })
        assertTrue(answer.waitedMs >= 200, "${answer.waitedMs}ms")
    }

    @Test fun `옛 호출자의 링크 오류로 비운 카드가 남으면 제한 시간 전에 조작을 끝내야 한다고 답한다`() {
        val uc = interactive(quietMs = 0)
        fx.compiler.overlay = setOf("demo.CardsKt")
        fx.renderer.asideFails = "java.lang.NoSuchMethodError: 'void demo.CardsKt.Shape(int)'"
        fx.renderer.asideFailsIf = { '@' !in it.previewId }
        uc.save()
        val answer = uc.waited(9_000)
        assertFalse(answer.complete)
        assertTrue(answer.asidesEnded)
        assertTrue(answer.waitedMs < 9_000, "${answer.waitedMs}ms")
    }

    @Test fun `옆 그림이 예외로 멈춰도 제한 시간 전에 답하고 다음 저장은 다시 기다린다`() {
        val uc = interactive(quietMs = 0)
        fx.renderer.asideThrows = { '@' !in it.previewId }
        uc.save()
        assertTrue(uc.waited(9_000).let { !it.complete && it.asidesEnded })

        fx.renderer.asideThrows = null
        uc.save()
        assertTrue(uc.waited(9_000).complete)
    }

    @Test fun `기다리는 사이 조작을 끝내면 나갈 때 채우기까지 기다려 답한다`() {
        val uc = interactive(quietMs = 60_000)
        uc.save()
        val waiting = uc.waiting(9_000)
        assertFalse(waiting.isDone)
        runBlocking { uc.boards.exitInteractiveCurrent("test") }
        val answer = waiting.get(10, TimeUnit.SECONDS) as WaitResult.BoardDone
        assertTrue(answer.complete)
        assertEquals(null, answer.interactiveCard)
    }

    @Test fun `채우기가 끝난 표시는 조작을 끝내면 지운다`() {
        val uc = interactive(quietMs = 0)
        uc.save()
        uc.workspace.state.awaitState("옆 채우기 끝") { it.asidesEnded() }
        runBlocking { uc.boards.exitInteractiveCurrent("test") }
        assertEquals(null, uc.workspace.now.asidesEndedAt)
    }
}
