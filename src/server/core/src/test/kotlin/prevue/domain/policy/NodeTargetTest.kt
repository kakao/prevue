package prevue.domain.policy

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.LazyItem
import prevue.domain.model.LazyList
import prevue.domain.model.LiveTree
import prevue.domain.model.ViewNode
import prevue.domain.policy.NodeTarget.Pick

class NodeTargetTest {
    private fun n(name: String, line: Int, left: Int, top: Int, right: Int, bottom: Int, file: String = "Card.kt") = ViewNode(name, file, line, left, top, right, bottom)
    private val screen = LiveTree(1000, 2000, emptyList())

    @Test fun `파일은 베이스네임으로 맞추고 번호는 1부터`() {
        assertEquals(NodeTarget.Spec("Card.kt", 12, null), NodeTarget.parse("/a/b/Card.kt:12"))
        assertEquals(NodeTarget.Spec("Card.kt", 12, 3), NodeTarget.parse("""C:\repo\Card.kt:12#3"""))
        assertEquals(NodeTarget.Spec("Card.kt", 12, null), NodeTarget.parse("""\\host\share\Card.kt:12"""))
        assertEquals(NodeTarget.Spec("""A\B.kt""", 12, null), NodeTarget.parse("""/repo/src/A\B.kt:12"""))
        assertEquals(NodeTarget.Spec("Card.kt", 12, 3), NodeTarget.parse("Card.kt:12#3"))
        assertNull(NodeTarget.parse("Card.kt"))
        assertNull(NodeTarget.parse("Card.kt:12#0"))
        assertNull(NodeTarget.parse("Card.kt:x"))
        assertNull(NodeTarget.parse("Card.kt:99999999999"))
        assertNull(NodeTarget.parse("Card.kt:3#99999999999"))
    }

    @Test fun `겹친 노드는 바깥 하나 · 반복은 읽는 순서 · 빈 박스는 뺀다`() {
        val nodes = listOf(
            n("Button", 30, 0, 900, 200, 1000), n("Text", 30, 20, 920, 180, 980),
            n("Button", 30, 0, 100, 200, 200), n("Text", 30, 20, 120, 180, 180),
            n("remember", 30, 0, 0, 0, 0), n("Button", 31, 0, 0, 10, 10),
        )
        val candidates = NodeTarget.candidates(nodes, NodeTarget.Spec("Card.kt", 30, null))
        assertEquals(listOf(100, 900), candidates.map { it.top })
        assertTrue(candidates.all { it.name == "Button" })
    }

    @Test fun `이름 있는 노드가 있으면 이름 없는 그룹은 뺀다`() {
        val nodes = listOf(n("", 77, 40, 40, 120, 4300), n("Button", 77, 0, 4400, 300, 4500))
        assertEquals(listOf("Button"), NodeTarget.candidates(nodes, NodeTarget.Spec("Card.kt", 77, null)).map { it.name })
        assertEquals(listOf(""), NodeTarget.candidates(listOf(n("", 5, 0, 0, 10, 10)), NodeTarget.Spec("Card.kt", 5, null)).map { it.name })
    }

    @Test fun `하나면 그것 · 여럿이면 고르게 · 번호가 넘치면 없다`() {
        val first = n("A", 1, 0, 0, 10, 10); val second = n("B", 1, 0, 50, 10, 60)
        assertEquals(Pick.Hit(first, 1, 1), NodeTarget.pick(listOf(first), null))
        assertEquals(Pick.Choose(listOf(first, second)), NodeTarget.pick(listOf(first, second), null))
        assertEquals(Pick.Hit(second, 2, 2), NodeTarget.pick(listOf(first, second), 2))
        assertEquals(Pick.NoSuch(3, listOf(first, second)), NodeTarget.pick(listOf(first, second), 3))
        assertEquals(Pick.Missing, NodeTarget.pick(emptyList(), null))
    }

    @Test fun `화면 안 · 다 보임 · 누를 자리`() {
        val below = n("B", 1, 0, 2100, 100, 2200)
        val cut = n("C", 1, 0, 1950, 100, 2050)
        assertFalse(NodeTarget.visible(below, screen))
        assertTrue(NodeTarget.visible(cut, screen))
        assertFalse(NodeTarget.shown(cut, screen))
        assertEquals(50 to 1975, NodeTarget.point(cut, screen))
        assertTrue(NodeTarget.shown(n("Big", 1, 0, -10, 1000, 2500), screen))
    }

    @Test fun `조상 박스 밖은 보이는 자리가 아니다`() {
        val grid = listOf(0, 213, 1000, 2000)
        val cut = ViewNode("Card", "Grid.kt", 1, 489, -93, 903, 225, grid)
        assertTrue(NodeTarget.visible(cut, screen))
        assertEquals(696 to 219, NodeTarget.point(cut, screen))
        assertFalse(NodeTarget.shown(cut, screen))
        assertFalse(NodeTarget.visible(ViewNode("Under", "Grid.kt", 1, 0, -300, 400, 0, grid), screen))
        assertTrue(NodeTarget.shown(ViewNode("In", "Grid.kt", 1, 0, 300, 400, 600, grid), screen))
    }

    @Test fun `보이는 박스는 노드 ∩ 조상 박스 ∩ 그림이다`() {
        val grid = listOf(0, 213, 1000, 2000)
        assertEquals(listOf(489, 213, 903, 225), NodeTarget.visibleBox(ViewNode("Cut", "Grid.kt", 1, 489, -93, 903, 225, grid), screen))
        assertEquals(listOf(0, 1950, 100, 2000), NodeTarget.visibleBox(n("C", 1, 0, 1950, 100, 2050), screen))
    }

    @Test fun `목록 위에 뜬 팝업의 노드는 뒤 목록의 순번으로 세지 않는다`() {
        val back = LazyList(0, 0, 1000, 2000, true, 40, (0 until 10).map { LazyItem(it, it, 0, it * 200, 1000, it * 200 + 200) })
        val front = LazyList(200, 500, 800, 1100, true, 9, listOf(LazyItem(3, 3, 200, 500, 800, 1100)), window = 1)
        val row = n("Row", 7, 200, 500, 800, 1100).copy(window = 1)
        assertNull(NodeTarget.number(listOf(row), listOf(back)).list)
        assertEquals(4 to front, NodeTarget.number(listOf(row), listOf(back, front)).let { it.all.single().n to it.list })
    }

    @Test fun `목록을 감싼 노드는 가운데에 놓인 칸의 순번을 받지 않고 바깥 목록의 칸이면 그 순번을 받는다`() {
        val inner = LazyList(100, 400, 900, 1000, true, 40, (0 until 3).map { LazyItem(it, it, 100, 400 + it * 200, 900, 600 + it * 200) })
        val outer = LazyList(0, 0, 1000, 2000, true, 9, listOf(LazyItem(5, 5, 0, 300, 1000, 1200)))
        val frame = n("LazyColumn", 7, 100, 400, 900, 1000)
        assertNull(NodeTarget.number(listOf(frame), listOf(inner)).list)
        assertNull(NodeTarget.number(listOf(n("Column", 6, 100, 300, 900, 1100)), listOf(inner)).list)
        assertEquals(6 to outer, NodeTarget.number(listOf(frame), listOf(inner, outer)).let { it.all.single().n to it.list })
    }

    @Test fun `목록 틀을 꽉 채우거나 넘치는 칸의 노드는 그 칸의 순번을 받는다`() {
        val page = LazyList(0, 0, 1000, 2000, true, 5, listOf(LazyItem(2, 2, 0, -100, 1000, 2300)))
        assertEquals(3 to page, NodeTarget.number(listOf(n("Page", 7, 0, -100, 1000, 2300)), listOf(page)).let { it.all.single().n to it.list })
    }
}
