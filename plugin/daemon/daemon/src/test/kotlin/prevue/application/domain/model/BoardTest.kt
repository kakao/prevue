package prevue.application.domain.model

import java.io.File
import kotlinx.coroutines.CompletableDeferred
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** 보드와 카드는 불변 값이다(D-51). 바꾸면 새 값이 나오고, `WorkspaceStore`가 CAS로 갈아 끼운다. */
class BoardTest {
    private val specs = (0 until 4).map { PreviewSpec("com.x.P$it", "P$it", emptyMap(), null, it) }
    private fun drawn(i: Int) = CardResult.WriteFailed(i, prevue.application.domain.model.Verbatim("x$i"))

    @Test fun `바꾸면 새 값이고 옛 값은 그대로다`() {
        val b = Board.open(File("A.kt"), specs, 9)
        assertEquals(3, b.focus)                                         // 넘치는 자리는 끝으로
        val next = b.record(1, 0, drawn(1)).advance().focusOn(2)
        assertNull(b.cards[1].result); assertEquals(0, b.gen); assertEquals(3, b.focus)
        assertTrue(next.cards[1].fresh(0)); assertFalse(next.cards[1].fresh(next.gen))
        assertEquals(1, next.gen); assertEquals(2, next.focus)
        assertEquals(b.epoch, next.epoch)                                // 같은 보드의 다음 모습이다
        assertNotEquals(b.epoch, Board.open(File("A.kt"), specs, 0).epoch)   // 다시 열면 다른 회차다
    }

    @Test fun `쓰는 중 표시는 같은 세대의 기록만 지운다`() {
        val f = CompletableDeferred<CardResult>()
        val c = Card(specs[0]).begin(1, f)
        assertSame(f, c.writing(1)); assertNull(c.writing(2))
        assertSame(f, c.record(0, drawn(0)).pending)                     // 옛 세대의 기록 — 새 세대의 쓰기는 아직이다
        val done = c.record(1, drawn(0))
        assertNull(done.pending); assertTrue(done.fresh(1))
    }

    @Test fun `숨은 사이에 취소된 쓰기는 쓰는 중 표시만 지운다`() {
        val cancelled = CompletableDeferred<CardResult>().apply { cancel() }
        val finished = CompletableDeferred<CardResult>().apply { complete(drawn(1)) }
        val settled = Board.open(File("A.kt"), specs, 0).begin(0, 0, cancelled).begin(1, 0, finished).settled()
        assertNull(settled.cards[0].pending); assertNull(settled.cards[0].result)
        assertNull(settled.cards[1].pending); assertTrue(settled.cards[1].fresh(0))
    }

    private fun shot(i: Int, pixels: Long?) = CardResult.Drawn(i, Shot(
        prevue.application.port.RenderOutput(
            ok = true, preview = specs[i], image = File("P$i-0.png"), tree = null, width = 1, height = 1, taskMs = 1, renderMs = 1,
            status = "SUCCESS", failure = null, message = null, freshLoader = false, pixels = pixels,
        ), null, 1, "cli", 0,
    ))

    @Test fun `직전 그림과 픽셀이 같으면 바뀌지 않은 카드다`() {
        val b = Board.open(File("A.kt"), specs, 0)
        val first = b.record(0, 0, shot(0, 7))
        assertTrue(first.view().cards[0].changed)
        val same = first.advance().let { it.record(0, it.gen, shot(0, 7)) }
        assertFalse(same.view().cards[0].changed)
        val other = same.advance().let { it.record(0, it.gen, shot(0, 8)) }
        assertTrue(other.view().cards[0].changed)
    }

    @Test fun `픽셀을 모르면 바뀐 것으로 친다`() {
        val b = Board.open(File("A.kt"), specs, 0).record(0, 0, shot(0, null))
        assertTrue(b.record(0, 0, shot(0, null)).view().cards[0].changed)
        assertTrue(b.record(0, 0, drawn(0)).view().cards[0].changed)
    }
}
