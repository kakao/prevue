package prevue.application.service

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.CardResult
import prevue.application.domain.model.DeviceModel
import prevue.application.domain.model.ScreenSize
import prevue.application.domain.model.SkipReason
import prevue.application.lang.Clock
import prevue.server.fake.Fixture
import prevue.server.fake.TestGraph
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.awaitState
import prevue.server.fake.awaitUntil

class BoardAsideFillTest {
    private val fx = Fixture()
    private val cells = DeviceModel.entries.size
    private val fold = cells - 1 + 6

    @AfterEach fun tearDown() = fx.close()

    private fun opened(quietMs: Long = 0): TestGraph =
        fx.graph(Clock(System::currentTimeMillis), quietMs = quietMs).also {
            runBlocking { it.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
            it.workspace.awaitBoardFilled()
        }

    private fun TestGraph.focus(size: ScreenSize? = null) = runBlocking { boards.focus(0, by = "test", size = size) }

    private fun TestGraph.save() = runBlocking { hotReload.applySave(listOf(fx.file.path), "test") }

    private fun TestGraph.cardSpecs() = workspace.now.board!!.cards.map { it.spec }

    private fun cardAsides() = fx.renderer.asides.filter { '@' !in it.previewId }

    @Test fun `조작 중 저장하면 잠잠할 때 다른 카드를 옆 태스크로 다시 그리고 라이브는 그대로다`() {
        val uc = opened()
        uc.focus()
        fx.renderer.shown.clear()

        uc.save()
        val closes = fx.renderer.closes.get()
        uc.workspace.awaitBoardFilled()

        val cards = uc.cardSpecs()
        assertEquals(listOf(cards[0]), fx.renderer.shown.toList(), "다른 카드를 라이브 태스크로 그렸다")
        assertEquals(cards.drop(1), cardAsides())
        assertEquals(cards.drop(1), fx.renderer.treeAsides.toList(), "카드는 가리키기에 쓸 트리를 남긴다")
        assertEquals(closes, fx.renderer.closes.get(), "카드를 그리느라 라이브를 닫았다")
        assertTrue(uc.workspace.now.interactive)
        assertEquals(cards[0], uc.workspace.now.current)
        val board = uc.workspace.now.board!!
        assertTrue(board.cards.drop(1).all { (it.result as CardResult.Drawn).shot.by == QuietFill.QUIET_BY })
    }

    @Test fun `입력이 잠잠하지 않으면 그리지 않고 나갈 때 채우기가 그린다`() {
        val uc = opened(quietMs = 60_000)
        uc.focus()
        uc.save()
        uc.quietFill.quietWaitGen.awaitState("새 회차의 잠잠함 대기") { it == uc.workspace.now.board!!.gen }
        assertEquals(emptyList<Any>(), cardAsides())
        val board = uc.workspace.now.board!!
        assertFalse(board.cards[1].fresh(board.gen))

        runBlocking { uc.boards.exitInteractiveCurrent("test") }
        uc.workspace.awaitBoardFilled()
        assertEquals(emptyList<Any>(), cardAsides())
    }

    @Test fun `지금 기기의 자세 · 크기 칸을 다 그린 뒤에 보드 카드를 그린다`() {
        val uc = opened()
        uc.focus(ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8))
        awaitUntil("자세 칸 한 바퀴") { fx.renderer.asides.size >= fold }
        val before = fx.renderer.asides.size
        uc.save()
        uc.workspace.awaitBoardFilled()
        awaitUntil("자세 칸 두 바퀴") { fx.renderer.asides.count { '@' in it.previewId } == fold * 2 }
        val after = fx.renderer.asides.drop(before)
        val firstCard = after.indexOfFirst { '@' !in it.previewId }
        assertEquals(fold, firstCard, "보드 카드가 자세 칸보다 먼저 그려졌다 — $after")
        assertEquals(uc.cardSpecs().drop(1), after.drop(firstCard))
    }

    @Test fun `자세 칸이 늘 예외를 던져도 칸마다 두 번에 그치고 보드 카드는 그린다`() {
        val uc = opened()
        fx.renderer.asideThrows = { '@' in it.previewId }
        uc.focus(ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8))
        awaitUntil("저장 전 회차의 자세 칸 두 바퀴") { fx.renderer.asides.count { '@' in it.previewId } == fold * 2 }
        uc.save()
        uc.workspace.awaitBoardFilled()
        assertEquals(uc.cardSpecs().drop(1), cardAsides())
        assertEquals(fold * 4, fx.renderer.asides.count { '@' in it.previewId })
    }

    private fun holdAtFirstCard(gate: CountDownLatch): CountDownLatch {
        var held = gate
        while ('@' in fx.renderer.asides.last().previewId) {
            val next = CountDownLatch(1)
            fx.renderer.asideGate = next
            held.countDown()
            held = next
            assertTrue(fx.renderer.asideEntered.tryAcquire(5, TimeUnit.SECONDS), "옆 태스크가 시작하지 않았다 — ${fx.renderer.asides.map { it.previewId }}")
        }
        return held
    }

    @Test fun `같은 회차 안 크기 바꾸기로 새로 빠진 자세 칸은 카드 단계 뒤에도 그린다`() {
        val uc = opened()
        val fold8 = ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8)
        uc.focus()
        assertTrue(fx.renderer.asideEntered.tryAcquire(cells, 5, TimeUnit.SECONDS), "원래 크기 회차의 막대 칸 — ${fx.renderer.asides.size}")
        awaitUntil("원래 크기 회차를 다 적었다") { uc.workspace.now.postures!!.shots.size == cells }

        val gate = CountDownLatch(1)
        fx.renderer.asideGate = gate
        uc.save()
        assertTrue(fx.renderer.asideEntered.tryAcquire(5, TimeUnit.SECONDS), "저장 뒤 옆 태스크가 시작하지 않았다")
        fx.renderer.exceptions += "렌더 예외"
        val failed = fx.scope.async(start = CoroutineStart.UNDISPATCHED) { uc.live.resize(fold8, "viewer") }
        val card = holdAtFirstCard(gate)
        runBlocking { failed.await() }
        val round = uc.workspace.now.postures!!.round
        assertTrue(fold8 !in uc.workspace.now.postures!!.shots, "라이브 첫 장이 실패했는데 fold8 칸이 있다")
        val firstCard = fx.renderer.asides.size - 1

        val resized = fx.scope.async(start = CoroutineStart.UNDISPATCHED) { uc.live.resize(fold8.copy(folded = true), "viewer") }
        card.countDown()
        fx.renderer.asideGate = null
        runBlocking { resized.await() }
        uc.workspace.awaitBoardFilled()
        val id = uc.workspace.now.board!!.focusCard.spec.previewId
        awaitUntil("새로 빠진 fold8 칸") { fold8 in uc.workspace.now.postures!!.shots }

        assertEquals(round, uc.workspace.now.postures!!.round, "크기 바꾸기가 회차를 새로 열었다")
        val after = fx.renderer.asides.drop(firstCard + 1).map { it.previewId }
        assertTrue("$id@${fold8.key}" in after, "카드 단계 뒤에 fold8 칸을 그리지 않았다 — $after")
    }

    @Test fun `저장 뒤 이미 새로 그린 카드는 나갈 때 다시 그리지 않는다`() {
        val uc = opened()
        uc.focus()
        uc.save()
        uc.workspace.awaitBoardFilled()
        fx.renderer.shown.clear()

        runBlocking { uc.boards.exitInteractiveCurrent("test") }
        uc.workspace.awaitBoardFilled()
        assertEquals(listOf(uc.cardSpecs()[0]), fx.renderer.shown.toList(), "나갈 때 첫 화면만 다시 그린다")
    }

    @Test fun `옆 그림이 옛 호출자의 링크 오류면 적지 않고 비워 나갈 때 고쳐 그리게 둔다`() {
        val uc = opened(quietMs = 60_000)
        uc.focus()
        fx.compiler.overlay = setOf("demo.CardsKt")
        fx.renderer.asideFails = "java.lang.NoSuchMethodError: 'void demo.CardsKt.Shape(int)'"

        val result = runBlocking { uc.boards.drawCard(1, force = true, by = "test") }

        assertEquals(CardResult.Skipped(1, SkipReason.INTERACTIVE), result)
        assertEquals(null, uc.workspace.now.board!!.cards[1].result)
        assertTrue(uc.workspace.now.interactive)
    }

    @Test fun `앞 회차의 옆 그림이 늦게 끝나도 새 회차의 옆 그림과 채우기 끝 표시가 남는다`() {
        val uc = opened()
        uc.focus()
        val gate = CountDownLatch(1)
        fx.renderer.writeHold = uc.cardSpecs()[1].previewId to gate
        fx.renderer.writeEntered.drainPermits()
        uc.save()
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS), "옆 그림 쓰기가 시작하지 않았다")
        val old = uc.workspace.now.board!!.cards[1].writing!!
        uc.save()
        uc.workspace.awaitBoardFilled()
        uc.workspace.state.awaitState("옆 채우기 끝") { it.asidesEnded() }
        val redrawn = uc.workspace.now.board!!.cards[1]

        gate.countDown()
        awaitUntil("앞 회차의 완료") { uc.cardWrites.running(old) == null }
        assertTrue(uc.workspace.now.board!!.cards[1] === redrawn, "앞 회차가 새 옆 그림을 덮었다")
        assertTrue(uc.workspace.now.asidesEnded())
    }

    @Test fun `앱 자신의 링크 오류는 오버레이 탓이 아니라 그대로 실패로 적는다`() {
        val uc = opened(quietMs = 60_000)
        uc.focus()
        fx.renderer.asideFails = "java.lang.NoSuchMethodError: 'void lib.Outside.call(int)'"

        val result = runBlocking { uc.boards.drawCard(1, force = true, by = "test") }

        assertTrue(result is CardResult.Drawn && !result.shot.ok, "$result")
        assertTrue(uc.workspace.now.interactive)
    }
}
