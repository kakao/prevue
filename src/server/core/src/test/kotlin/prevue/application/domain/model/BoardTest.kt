package prevue.application.domain.model

import prevue.server.fake.asSourceFile
import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class BoardTest {
    private val specs = (0 until 4).map { PreviewSpec("com.x.P$it", "P$it", emptyMap(), null, it) }
    private fun drawn(index: Int) = CardResult.WriteFailed(index, prevue.application.domain.model.Verbatim("x$index"))

    @Test fun `바꾸면 새 값이고 옛 값은 그대로다`() {
        val board = Board.open(File("A.kt").asSourceFile(), specs, 9)
        assertEquals(3, board.focus)
        val next = board.record(1, 0, drawn(1)).advance().focusOn(2)
        assertNull(board.cards[1].result); assertEquals(0, board.gen); assertEquals(3, board.focus)
        assertTrue(next.cards[1].fresh(0)); assertFalse(next.cards[1].fresh(next.gen))
        assertEquals(1, next.gen); assertEquals(2, next.focus)
        assertEquals(board.epoch, next.epoch)
        assertNotEquals(board.epoch, Board.open(File("A.kt").asSourceFile(), specs, 0).epoch)
    }

    @Test fun `진행 표시는 그 그리기의 완료만 지우고 결과를 적는다`() {
        val write = CardWrite(1, 1)
        val card = Card(specs[0]).begin(write)
        assertEquals(write, card.writing(1)); assertNull(card.writing(2))
        val done = card.end(write, drawn(0))
        assertNull(done.writing); assertTrue(done.fresh(1))
        assertSame(done, done.end(write, drawn(1)))
    }

    @Test fun `늦게 끝난 앞 회차는 다음 회차의 진행 표시와 결과를 건드리지 않는다`() {
        val old = CardWrite(1, 0)
        val next = CardWrite(2, 1)
        val writing = Card(specs[0]).begin(old).begin(next)
        assertSame(writing, writing.end(old, drawn(0)))
        val done = writing.end(next, drawn(1))
        assertSame(done, done.end(old, drawn(0)))
        assertTrue(done.fresh(1))
    }

    @Test fun `같은 회차를 다시 그리면 먼저 시작한 완료는 버린다`() {
        val first = CardWrite(1, 0)
        val second = CardWrite(2, 0)
        val card = Card(specs[0]).begin(first).begin(second).end(first, drawn(0))
        assertEquals(second, card.writing(0)); assertNull(card.result)
        assertEquals(drawn(1), card.end(second, drawn(1)).end(first, drawn(0)).result)
    }

    @Test fun `취소는 제 진행 표시만 지우고 앞 결과와 다음 회차의 표시를 남긴다`() {
        val old = CardWrite(1, 0)
        val cancelled = Card(specs[0]).record(0, drawn(0)).begin(old).end(old, null)
        assertNull(cancelled.writing); assertEquals(drawn(0), cancelled.result); assertTrue(cancelled.fresh(0))
        val next = CardWrite(2, 1)
        assertEquals(next, Card(specs[0]).begin(old).begin(next).end(old, null).writing(1))
    }

    @Test fun `직접 적은 결과는 그 전에 시작한 그리기의 완료가 덮지 못한다`() {
        val write = CardWrite(1, 0)
        val card = Card(specs[0]).begin(write).record(0, drawn(1))
        assertNull(card.writing)
        assertEquals(drawn(1), card.end(write, drawn(0)).result)
    }

    @Test fun `그림을 비워도 쓰는 중인 그리기의 결과는 받는다`() {
        val write = CardWrite(1, 0)
        val card = Card(specs[0]).record(0, drawn(0)).begin(write).forget()
        assertNull(card.result); assertFalse(card.fresh(0)); assertEquals(write, card.writing(0))
        assertEquals(drawn(1), card.end(write, drawn(1)).result)
    }

    @Test fun `잃은 그림을 비울 때 그 사이 새로 적힌 결과는 남긴다`() {
        val lost = shot(0, 1)
        val board = Board.open(File("A.kt").asSourceFile(), specs, 0).record(0, 0, lost).record(1, 0, shot(1, 1))
        assertNull(board.forgetLost(listOf(lost)).cards[0].result)
        val redrawn = board.record(0, 0, shot(0, 1))
        assertSame(redrawn.cards[0], redrawn.forgetLost(listOf(lost)).cards[0])
    }

    private fun shot(index: Int, pixels: Long?) = CardResult.Drawn(index, Shot(
        prevue.application.domain.model.RenderOutput(
            ok = true, preview = specs[index], image = RenderArtifact("/P$index-0.png", "P$index-0.png"), tree = null, width = 1, height = 1, taskMs = 1, renderMs = 1,
            status = "SUCCESS", failure = null, message = null, freshLoader = false, pixels = pixels,
        ), null, 1, "cli", 0,
    ))

    @Test fun `직전 그림과 픽셀이 같으면 바뀌지 않은 카드다`() {
        val first = Board.open(File("A.kt").asSourceFile(), specs, 0).record(0, 0, shot(0, 7))
        assertTrue(first.view().cards[0].changed)
        val same = first.advance().let { it.record(0, it.gen, shot(0, 7)) }
        assertFalse(same.view().cards[0].changed)
        val other = same.advance().let { it.record(0, it.gen, shot(0, 8)) }
        assertTrue(other.view().cards[0].changed)
    }

    @Test fun `픽셀을 모르면 바뀐 것으로 친다`() {
        val unknown = Board.open(File("A.kt").asSourceFile(), specs, 0).record(0, 0, shot(0, null))
        assertTrue(unknown.record(0, 0, shot(0, null)).view().cards[0].changed)
        assertTrue(unknown.record(0, 0, drawn(0)).view().cards[0].changed)
    }
}
