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

    private val popup = Layout(null)
    private val popupText = Layout(popup)

    private fun node(name: String, line: Int, layout: Layout?, vararg children: ComposeNode) =
        ComposeNode(name, "Card.kt", line, listOf(0, line, 10, line + 10), null, layout, children.toList())

    private fun inPopup(name: String, line: Int, box: List<Int>, layout: Layout?, vararg children: ComposeNode) =
        ComposeNode(name, "Card.kt", line, box, null, layout, children.toList(), window = 1)

    private val tree = listOf(
        node("Screen", 1, root,
            node("Column", 2, scroll, node("Chip", 3, null, node("Box", 4, spare)), node("Chip", 3, null, node("Box", 4, chip, node("Text", 5, chipText)))),
            node("AddBar", 6, null, node("Box", 7, addBar, node("Button", 8, null, node("Surface", 9, button)))),
            inPopup("Popup", 20, listOf(0, 0, 0, 0), null,
                inPopup("PopupLayout", 21, listOf(0, 0, 50, 50), popup, inPopup("Label", 22, listOf(10, 10, 40, 40), popupText))),
        ),
    )

    private fun over(target: Pair<String, Int>, vararg receivers: Layout, top: Any = root, x: Int = 5, y: Int = 5): Cover =
        TouchCover(tree, top, { (it as Layout).placed }) { (it as Layout).parent }
            .over(ViewNode(target.first, "Card.kt", target.second, 0, target.second, 10, target.second + 10), receivers.toList(), x, y)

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

    @Test fun `겨냥한 노드를 못 찾으면 모른다`() {
        assertTrue(over("Chip" to 99, button) is Cover.Unknown)
    }

    private fun names(cover: Cover) = (cover as Cover.By).path.map { it.name }

    @Test fun `다른 창이 터치를 받으면 그 창에서 받은 노드가 덮은 것이다`() {
        assertEquals(listOf("Popup", "PopupLayout", "Label"), names(over(aimed, popup, popupText, top = popup, x = 20, y = 20)))
    }

    @Test fun `다른 창에 받는 노드가 없으면 그 자리의 가장 안쪽 노드가 덮은 것이다`() {
        assertEquals(listOf("Popup", "PopupLayout", "Label"), names(over(aimed, top = popup, x = 20, y = 20)))
        assertEquals(listOf("Popup", "PopupLayout"), names(over(aimed, top = popup, x = 5, y = 5)))
    }

    @Test fun `다른 창의 바깥 자리면 그 창을 연 호출과 창의 상자를 낸다`() {
        val path = (over(aimed, top = popup, x = 90, y = 90) as Cover.By).path
        assertEquals(listOf("Popup" to listOf(0, 0, 0, 0), "" to listOf(0, 0, 50, 50)), path.map { it.name to it.sameBox })
    }

    @Test fun `터치를 받는 창이 트리에 없으면 덮은 노드 없이 덮였다고 한다`() {
        val unknown = Layout(null)
        assertEquals(Cover.By(emptyList()), over(aimed, Layout(unknown), top = unknown))
    }

    @Test fun `같은 창의 다른 Compose 뷰에 있는 노드면 모른다`() {
        val embedded = Layout(null)
        val both = listOf(node("Screen", 1, root, node("Bar", 2, addBar), node("Embedded", 3, embedded)))
        val cover = TouchCover(both, root, { true }) { (it as Layout).parent }.over(ViewNode("Embedded", "Card.kt", 3, 0, 3, 10, 13), listOf(root, addBar), 5, 8)
        assertTrue(cover is Cover.Unknown)
    }

    @Test fun `다른 창이 덮으면 팝업을 감싼 본문의 노드는 덮은 것에 넣지 않는다`() {
        val wrapped = listOf(node("Screen", 1, root, node("Chip", 3, chip), node("Picker", 6, null,
            node("Anchor", 7, addBar), inPopup("Popup", 20, listOf(0, 0, 0, 0), null, inPopup("Label", 22, listOf(0, 0, 40, 40), popup)))))
        val cover = TouchCover(wrapped, popup, { true }) { (it as Layout).parent }.over(ViewNode("Chip", "Card.kt", 3, 0, 3, 10, 13), listOf(popup), 5, 8)
        assertEquals(listOf("Popup", "Label"), names(cover))
    }

    @Test fun `팝업 안의 노드를 겨냥하면 그 창에서 판정한다`() {
        val label = ViewNode("Label", "Card.kt", 22, 10, 10, 40, 40)
        fun cover(vararg receivers: Layout) = TouchCover(tree, popup, { (it as Layout).placed }) { (it as Layout).parent }.over(label, receivers.toList(), 25, 25)
        assertEquals(Cover.Clear, cover(popup, popupText))
        assertEquals(Cover.Clear, cover())
    }

    @Test fun `본문과 팝업을 함께 담은 노드는 본문의 레이아웃으로 판정한다`() {
        val both = listOf(ComposeNode("Menu", "Card.kt", 1, listOf(0, 0, 10, 10), null, null, listOf(node("Anchor", 2, chip), inPopup("Label", 22, listOf(10, 10, 40, 40), popup))))
        fun cover(top: Layout, vararg receivers: Layout) = TouchCover(both, top, { true }) { (it as Layout).parent }
            .over(ViewNode("Menu", "Card.kt", 1, 0, 0, 10, 10), receivers.toList(), 5, 5)
        assertEquals(Cover.Clear, cover(root, chip))
        assertTrue(cover(popup, popup) is Cover.By)
    }
}
