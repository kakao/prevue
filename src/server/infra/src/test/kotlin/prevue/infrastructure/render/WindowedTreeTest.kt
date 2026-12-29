package prevue.infrastructure.render

import java.util.IdentityHashMap
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class WindowedTreeTest {
    private class Layout(val parent: Layout?)

    private val content = Layout(null)
    private val dialog = Layout(null)
    private val menu = Layout(null)
    private val windows = IdentityHashMap<Any, ComposeWindow>().apply {
        put(dialog, ComposeWindow(1, 100, 500))
        put(menu, ComposeWindow(2, 30, 700))
    }

    private fun node(name: String, layout: Layout?, box: List<Int>, vararg children: ComposeNode) =
        ComposeNode(name, "A.kt", 1, box, null, layout, children.toList())

    private fun placed(vararg tree: ComposeNode): Map<String, Pair<Int, List<Int>>> = buildMap {
        fun walk(nodes: List<ComposeNode>) { for (node in nodes) { put(node.name, node.window to node.bounds); walk(node.children) } }
        walk(WindowedTree(windows) { (it as Layout).parent }.place(tree.toList()))
    }

    private val none = listOf(0, 0, 0, 0)

    @Test fun `팝업 안의 노드만 창이 놓인 만큼 옮기고 겹쳐 뜬 창은 제 자리로 옮긴다`() {
        val at = placed(
            node("Screen", content, listOf(0, 0, 400, 900),
                node("AlertDialog", null, none,
                    node("remember", null, none),
                    node("Body", null, listOf(0, 0, 200, 100),
                        node("BodyLayout", Layout(dialog), listOf(0, 0, 200, 100),
                            node("DropdownMenu", null, none, node("Item", null, listOf(5, 5, 50, 20), node("ItemLayout", Layout(menu), listOf(5, 5, 50, 20))))))),
                node("Label", Layout(content), listOf(10, 10, 20, 20))),
        )
        assertEquals(0 to listOf(0, 0, 400, 900), at["Screen"])
        assertEquals(1 to none, at["AlertDialog"])
        assertEquals(1 to listOf(100, 500, 300, 600), at["Body"])
        assertEquals(1 to listOf(100, 500, 300, 600), at["BodyLayout"])
        assertEquals(2 to listOf(35, 705, 80, 720), at["Item"])
        assertEquals(2 to listOf(35, 705, 80, 720), at["ItemLayout"])
        assertEquals(0 to listOf(10, 10, 20, 20), at["Label"])
    }

    @Test fun `본문과 팝업을 함께 담은 묶음은 본문에 남는다`() {
        val at = placed(node("MenuButton", null, listOf(0, 0, 40, 40), node("Popup", null, none, node("Item", menu, listOf(0, 0, 9, 9))), node("Button", content, listOf(0, 0, 40, 40))))
        assertEquals(0 to listOf(0, 0, 40, 40), at["MenuButton"])
        assertEquals(2 to listOf(30, 700, 39, 709), at["Item"])
    }
}
