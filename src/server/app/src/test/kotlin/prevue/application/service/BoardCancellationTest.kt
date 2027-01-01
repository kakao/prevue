package prevue.application.service

import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.service.WorkspaceStatus.Companion.lastAnswer
import prevue.domain.model.CardResult
import prevue.domain.model.RenderFact.NO
import prevue.domain.model.RenderFact.YES
import prevue.domain.model.RenderState
import prevue.server.fake.Fixture
import prevue.server.fake.TestGraph
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.awaitUntil

class BoardCancellationTest {
    private val fx = Fixture(previews = 4)
    private val job = SupervisorJob()
    private val server = CoroutineScope(job + Dispatchers.Default)

    @AfterEach fun tearDown() {
        fx.renderer.hold.countDown()
        runBlocking { job.cancelAndJoin() }
        fx.close()
    }

    private fun opened(): TestGraph = fx.graph(scope = server).also {
        runBlocking { it.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
    }

    @Test fun `카드를 그리는 중에 채우기가 취소되면 다 채웠다고 적지 않는다`() {
        fx.renderer.holdAfter = 1
        fx.renderer.hold = CountDownLatch(1)
        val uc = opened()
        assertTrue(fx.renderer.showEntered.tryAcquire(2, 5, TimeUnit.SECONDS), "채우기가 카드 1을 그리지 않았다")

        job.cancel()
        fx.renderer.hold.countDown()
        runBlocking { job.join() }

        assertEquals(null, uc.workspace.now.boardFill, "취소된 채우기가 끝까지 돌아 채움을 적었다")
        assertEquals(2, fx.renderer.shown.size, "취소 뒤에도 다음 카드를 그렸다 — ${fx.renderer.shown.map { it.previewId }}")
    }

    @Test fun `쓰는 중에 취소되면 기다리던 쪽은 취소를 받고 카드에 쓰기 실패가 남지 않는다`() {
        val uc = opened()
        uc.workspace.awaitBoardFilled()
        fx.renderer.writeParks = uc.workspace.now.board!!.cards[2].spec.previewId
        val waiting = fx.scope.async { runCatching { uc.boards.drawCard(2, force = true, by = "test") } }
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS), "카드 2의 쓰기가 시작하지 않았다")

        runBlocking { job.cancelAndJoin() }

        val result = runBlocking { waiting.await() }
        assertTrue(result.exceptionOrNull() is CancellationException, "기다리던 쪽이 취소 대신 $result 를 받았다")
        assertFalse(uc.workspace.now.board!!.cards[2].result is CardResult.WriteFailed, "취소를 쓰기 실패로 적었다")
        assertEquals(null, uc.workspace.now.board!!.cards[2].writing, "취소된 카드가 쓰는 중으로 남았다")
    }

    @Test fun `숨은 탭의 쓰기가 취소되면 기다리던 쪽은 취소를 받고 그 탭의 진행 표시도 지운다`() {
        val uc = opened()
        uc.workspace.awaitBoardFilled()
        val before = uc.workspace.now.board!!.cards[2].result
        fx.renderer.writeParks = uc.workspace.now.board!!.cards[2].spec.previewId
        val waiting = fx.scope.async { runCatching { uc.boards.drawCard(2, force = true, by = "test") } }
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS), "카드 2의 쓰기가 시작하지 않았다")
        runBlocking { uc.tabs.openPreview(fx.previewFile("B").path, null, emptyMap(), "test") }

        runBlocking { job.cancelAndJoin() }

        assertTrue(runBlocking { waiting.await() }.exceptionOrNull() is CancellationException)
        val hidden = uc.workspace.now.tabs.single { it.key == fx.file.canonicalPath }.board!!.cards[2]
        assertEquals(null, hidden.writing)
        assertTrue(hidden.result === before)
    }

    @Test fun `서버가 이미 닫힌 뒤에 청한 그리기도 멈추지 않고 취소를 받는다`() {
        val uc = opened()
        uc.workspace.awaitBoardFilled()
        runBlocking { job.cancelAndJoin() }
        val late = fx.scope.async { runCatching { uc.boards.drawCard(2, force = true, by = "test") } }
        awaitUntil("취소 전달") { late.isCompleted }
        assertTrue(runBlocking { late.await() }.exceptionOrNull() is CancellationException)
        assertEquals(null, uc.workspace.now.board!!.cards[2].writing)
    }

    @Test fun `그리기는 저장을 기다리지 않고 저장이 끝나야 새 결과를 카드에 싣는다`() {
        val uc = opened()
        uc.workspace.awaitBoardFilled()
        val before = uc.workspace.now.board!!.cards[2].result
        val gate = CountDownLatch(1)
        fx.renderer.writeHold = uc.workspace.now.board!!.cards[2].spec.previewId to gate

        val started = runBlocking { uc.boards.drawCard(2, force = true, by = "again", await = false) }
        assertTrue(started is CardResult.Pending, "저장을 기다리고 돌아왔다: $started")
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS), "카드 2의 쓰기가 시작하지 않았다")
        assertSame(before, uc.workspace.now.board!!.cards[2].result)

        gate.countDown()
        awaitUntil("새 결과가 카드에 실리기") { uc.workspace.now.board!!.cards[2].result !== before }
        val drawn = runBlocking { uc.boards.drawCard(2, force = false, by = "test") } as CardResult.Drawn
        assertEquals("again", drawn.shot.by)
        assertTrue(drawn.shot.out.image != null)
    }

    @Test fun `포커스 카드만 강제로 다시 그려도 상태의 마지막 그림은 저장 전 회차로 남는다`() {
        val uc = opened()
        uc.workspace.awaitBoardFilled()
        val board = uc.workspace.now.board!!
        val before = uc.status.read().last
        runBlocking { uc.boards.drawCard(board.focus, force = true, by = "force") }
        assertSame(before, uc.status.read().last)
        assertTrue(uc.status.read().lastAnswer().ok)
        val gate = CountDownLatch(1)
        fx.renderer.writeHold = board.focusCard.spec.previewId to gate
        val saving = fx.scope.async { uc.hotReload.applySave(listOf(fx.file.path), "save") }
        try {
            assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS))
            val during = uc.status.read()
            assertSame(before, during.last)
            assertEquals(RenderState(YES, NO), during.lastAnswer().assessment.overall)
            assertFalse(during.lastAnswer().ok)
        } finally {
            gate.countDown()
            runBlocking { saving.await() }
        }
        assertTrue(uc.status.read().lastAnswer().ok)
    }

    @Test fun `저장 뒤에 끝난 이전 회차의 카드 응답은 새 그림의 변경 여부를 가져오지 않는다`() {
        val uc = opened()
        uc.workspace.awaitBoardFilled()
        val gate = CountDownLatch(1)
        fx.renderer.writeHold = uc.workspace.now.board!!.cards[2].spec.previewId to gate
        val late = fx.scope.async { uc.boards.drawCardSnapshot(2, force = true, by = "old") }
        try {
            assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS))
            runBlocking { uc.hotReload.applySave(listOf(fx.file.path), "save") }
            uc.workspace.awaitBoardFilled()
        } finally {
            gate.countDown()
        }
        val old = runBlocking { late.await() }
        assertEquals(null, old.changed)
        assertFalse(old.renderAnswer().ok)
        assertEquals(RenderState(YES, NO), old.renderAnswer().assessment.overall)
        assertEquals(RenderState(YES, YES), uc.status.boardSnapshot()!!.assessment.cards[2])
    }

    @Test fun `저장에 실패한 카드는 쓰기 실패로 남는다`() {
        val uc = opened()
        uc.workspace.awaitBoardFilled()
        fx.renderer.writeThrows = uc.workspace.now.board!!.cards[2].spec.previewId to IOException("디스크 가득")

        val failed = runBlocking { uc.boards.drawCard(2, force = true, by = "test") }

        assertTrue(failed is CardResult.WriteFailed, "쓰기 실패 대신 $failed 를 받았다")
        assertTrue(uc.workspace.now.board!!.cards[2].result is CardResult.WriteFailed)
    }

    @Test fun `한 카드에서 예외나 Error가 나도 채우기는 남은 카드를 그리고 끝까지 간다`() {
        fx.renderer.showThrowsIf = { spec ->
            when (spec.functionName) {
                "Card1" -> IllegalStateException("렌더러가 죽었다")
                "Card2" -> NoClassDefFoundError("demo/Gone")
                else -> null
            }
        }
        val uc = opened()

        awaitUntil("채움 기록") { uc.workspace.now.boardFill != null }
        awaitUntil("예외 뒤 남은 카드") { uc.workspace.now.board!!.let { it.cards[3].hasResultFor(it.gen) } }
        val board = uc.workspace.now.board!!
        assertFalse(board.cards[1].hasResultFor(board.gen), "예외 난 카드가 그린 것으로 적혔다")
        assertFalse(board.cards[2].hasResultFor(board.gen), "Error 난 카드가 그린 것으로 적혔다")
    }
}
