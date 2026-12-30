package prevue.domain.policy

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import prevue.domain.model.ListItem
import prevue.domain.model.ListState
import prevue.domain.model.LiveTree
import prevue.domain.model.Popup
import prevue.domain.model.SemanticNode
import prevue.domain.model.Semantics
import prevue.domain.model.ViewNode
import org.junit.jupiter.api.Test

class ScrollingTest {
    private val pane = listOf(100, 200, 900, 1200)

    @Test
    fun `한 화면은 판 높이의 PAGE 만큼 판 가운데서 WHEEL 조각으로 굴린다`() {
        assertEquals(Scrolling.Roll(500, 700, 0f, 800f, 4), Scrolling.roll(pane, 1.0, horizontal = false))
        assertEquals(Scrolling.Roll(500, 700, -320f, 0f, 2), Scrolling.roll(pane, -0.5, horizontal = true))
    }

    private fun card(top: Int) = ViewNode("Card", "A.kt", 3, 100, top, 900, top + 100)
    private fun label(top: Int, number: Int) = SemanticNode(100, top, 900, top + 100, Semantics(text = "${number}번"))
    private fun list(first: Int) = ListState(1, true, 100, 800, 1000, 0, true, true, (0 until 10).map { ListItem(first + it, null, 0, it * 100, 800, 100) })

    @Test
    fun `칸 높이가 같아 칸 단위로 멈춰 상자가 굴리기 전과 같아도 다른 칸이 보이면 굴렀다`() {
        val boxes = (0 until 10).map { card(200 + it * 100) }
        val before = LiveTree(1000, 1400, boxes, states = listOf(list(0)), semantics = (0 until 10).map { label(200 + it * 100, it + 1) })
        val after = LiveTree(1000, 1400, boxes, states = listOf(list(50)), semantics = (0 until 10).map { label(200 + it * 100, it + 51) })
        assertTrue(Scrolling.moved(before.copy(semantics = emptyList()), after.copy(semantics = emptyList()), pane), "시맨틱 없는 칸도 목록 칸 번호로 가린다")
        assertTrue(Scrolling.moved(before.copy(states = emptyList()), after.copy(states = emptyList()), pane), "목록 상태가 없는 Column 도 내용으로 가린다")
        assertFalse(Scrolling.moved(before, before, pane))
    }

    @Test
    fun `굴린 상자 밖에서 넘어가는 목록과 상자 안의 진행 표시는 굴렀다로 치지 않는다`() {
        val boxes = (0 until 10).map { card(200 + it * 100) }
        val away = { first: Int -> list(first).copy(id = 2, width = 500, origin = 2000 to 0) }
        val busy = { progress: String -> SemanticNode(100, 200, 900, 300, Semantics(text = "1번", stateDescription = progress)) }
        val before = LiveTree(1000, 1400, boxes, states = listOf(list(0), away(0)), semantics = listOf(busy("10%")))
        val after = LiveTree(1000, 1400, boxes, states = listOf(list(0), away(5)), semantics = listOf(busy("40%")))
        assertFalse(Scrolling.moved(before, after, pane), "끝에 닿은 목록을 굴렀다고 답하면 에이전트가 끝에서 scroll 을 되풀이한다")
    }

    private val down = ScrollReport.Pane(listOf(0, 0, 1000, 1000), vertical = true, forward = true)
    private fun column(top: Int) = LiveTree(1000, 1000, listOf(ViewNode("Text", "Col.kt", 5, 0, top, 1000, top + 200)))
    private fun seek(top: Int) = Scrolling.Seek(ScrollUntil.Target.Line(NodeTarget.Spec("Col.kt", 5, null)), column(top), down)

    @Test
    fun `대상이 안 보이면 한 화면마다, 일부라도 보이면 조각마다 확인하고 다 보여야 멈춘다`() {
        val seek = seek(top = 2000)
        assertEquals(listOf(false, false, false, true, false, false, false, true), List(8) { seek.due() })
        assertFalse(seek.stops(ScrollUntil.Observed(column(1200))))
        assertFalse(seek.due())
        assertFalse(seek.stops(ScrollUntil.Observed(column(900))))
        assertEquals(listOf(true, true), List(2) { seek.due() })
        assertTrue(seek.stops(ScrollUntil.Observed(column(800))))
    }

    @Test
    fun `굴리기 전에 일부 보이면 첫 조각부터 확인하고, 다 보이면 굴릴 것이 없다`() {
        assertTrue(seek(top = 900).due())
        assertFalse(seek(top = 900).whole)
        assertTrue(seek(top = 800).whole)
    }

    @Test
    fun `화면 수가 없으면 한 화면, 대상이 있으면 10화면이고 더 달라고 해도 10화면에서 자른다`() {
        assertEquals(listOf(1.0, 10.0, 3.0), listOf(Scrolling.screens(null, false), Scrolling.screens(null, true), Scrolling.screens(3.0, true)))
        assertEquals(Scrolling.roll(pane, 10.0, horizontal = false), Scrolling.roll(pane, 100.0, horizontal = false))
        assertEquals(Scrolling.Roll(500, 700, 0f, -8000f, 40), Scrolling.roll(pane, -100.0, horizontal = false))
    }

    @Test fun `at 없이 굴리면 앞에 뜬 팝업의 화면 안 상자를 굴린다`() {
        val screen = LiveTree(1000, 2000, emptyList())
        val picked = Scrolling.pick(null, null, false, screen, Popup(2, listOf(-50, 300, 400, 2100))) as Scrolling.Picked.Found
        assertEquals(listOf(0, 300, 400, 2000) to 2, picked.container.box to picked.window)
        assertEquals(listOf(0, 0, 1000, 2000) to 0, (Scrolling.pick(null, null, false, screen) as Scrolling.Picked.Found).let { it.container.box to it.window })
    }

    @Test fun `다른 창에서 움직인 것은 굴러간 것으로 세지 않는다`() {
        fun at(top: Int) = LiveTree(1000, 1000, listOf(ViewNode("Row", "Col.kt", 5, 0, top, 1000, top + 100, window = 1)))
        assertFalse(Scrolling.moved(at(0), at(50), listOf(0, 0, 1000, 1000)))
        assertTrue(Scrolling.moved(at(0), at(50), listOf(0, 0, 1000, 1000), window = 1))
    }
}
