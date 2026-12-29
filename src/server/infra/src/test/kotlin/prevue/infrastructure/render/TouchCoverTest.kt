package prevue.infrastructure.render

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.Cover
import prevue.application.domain.model.ViewNode

class TouchCoverTest {
    private class Layout(val parent: Layout?, val placed: Boolean = true)

    private val root = Layout(null)
    private val scroll = Layout(root)
    private val chip = Layout(scroll)
    private val chipText = Layout(chip)
    private val addBar = Layout(root)
    private val button = Layout(addBar)
    private val hidden = Layout(button)
    private val spare = Layout(scroll, placed = false)

    private fun node(name: String, line: Int, layout: Layout?, vararg children: ComposeNode) =
        ComposeNode(name, "Card.kt", line, listOf(0, line, 10, line + 10), null, layout, children.toList())

    private val tree = listOf(
        node("Screen", 1, root,
            node("Column", 2, scroll, node("Chip", 3, null, node("Box", 4, spare)), node("Chip", 3, null, node("Box", 4, chip, node("Text", 5, chipText)))),
            node("AddBar", 6, null, node("Box", 7, addBar, node("Button", 8, null, node("Surface", 9, button)))),
        ),
    )

    private fun over(target: Pair<String, Int>, vararg receivers: Layout, top: Any = root): Cover =
        TouchCover(tree, top, { (it as Layout).placed }) { (it as Layout).parent }
            .over(ViewNode(target.first, "Card.kt", target.second, 0, target.second, 10, target.second + 10), receivers.toList())

    private val aimed = "Chip" to 3

    @Test fun `터치를 겨냥한 노드나 그 안이 받으면 덮이지 않았다`() {
        assertEquals(Cover.Clear, over(aimed, scroll, chip))
        assertEquals(Cover.Clear, over(aimed, chipText))
    }

    @Test fun `배치되지 않은 쌍둥이가 앞에 있어도 배치된 노드로 판정한다`() {
        assertEquals(Cover.Clear, over(aimed, chip))
        assertTrue(over(aimed, button) is Cover.By)
    }

    @Test fun `터치를 겨냥한 노드의 바깥만 받거나 아무도 안 받으면 덮이지 않았다`() {
        assertEquals(Cover.Clear, over("Text" to 5, scroll, chip))
        assertEquals(Cover.Clear, over(aimed))
    }

    @Test fun `무관한 노드가 받으면 갈라진 뒤의 경로를 바깥부터 낸다`() {
        val by = over(aimed, root, button) as Cover.By
        assertEquals(listOf("AddBar", "Box", "Button", "Surface"), by.path.map { it.name })
    }

    @Test fun `겨냥한 노드와 무관한 노드가 함께 받으면 덮이지 않았다`() {
        assertEquals(Cover.Clear, over(aimed, chip, button))
    }

    @Test fun `받은 레이아웃이 트리에 없으면 트리에 있는 가장 가까운 바깥을 낸다`() {
        assertEquals("Surface", (over(aimed, hidden) as Cover.By).path.last().name)
    }

    @Test fun `겨냥한 노드를 못 찾거나 다른 창에 있으면 모른다`() {
        assertTrue(over("Chip" to 99, button) is Cover.Unknown)
        assertTrue(over(aimed, button, top = Layout(null)) is Cover.Unknown)
    }
}
