package prevue.domain.policy

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.LazyItem
import prevue.domain.model.LazyList
import prevue.domain.model.ListItem
import prevue.domain.model.ListState
import prevue.domain.model.LiveTree
import prevue.domain.model.SemanticNode
import prevue.domain.model.Semantics
import prevue.domain.model.ViewNode
import prevue.domain.policy.ScrollUntil.Observed
import prevue.domain.policy.ScrollUntil.Sight
import prevue.domain.policy.ScrollUntil.Source

class ScrollUntilTest {
    private val screen = listOf(0, 0, 1000, 1000)
    private val down = ScrollReport.Pane(screen, vertical = true, forward = true)

    private fun rows(from: Int, to: Int, shift: Int) = (from..to).map { ListItem(it, null, 0, it * 200 - shift, 1000, 200) }

    private fun state(items: List<ListItem>) = ListState(7, true, 100, 1000, 1000, 0, true, false, items, 0 to 0)

    private fun labels(items: List<ListItem>) = items.map { SemanticNode(0, maxOf(it.y, 0), 1000, minOf(it.y + it.height, 1000), Semantics(text = "${it.index + 1}번")) }

    private fun tree(items: List<ListItem>, nodes: List<ViewNode> = emptyList(), lists: List<LazyList> = emptyList()) =
        LiveTree(1000, 1000, nodes, lists, listOf(state(items)), labels(items))

    @Test fun `파일 라인 모양이면 소스 줄, 아니면 글자다`() {
        assertEquals(ScrollUntil.Target.Line(NodeTarget.Spec("Card.kt", 12, 87)), ScrollUntil.parse("ui/Card.kt:12#87"))
        assertEquals(ScrollUntil.Target.Text("87번"), ScrollUntil.parse("87번"))
        assertEquals(ScrollUntil.Target.Text("시간: 12"), ScrollUntil.parse("시간: 12"))
        assertNull(ScrollUntil.parse(" "))
    }

    @Test fun `게으른 목록의 글자 대상은 들어오면 가깝고 다 보이면 멈춘다`() {
        val watch = ScrollUntil.watch(ScrollUntil.Target.Text("6번"), tree(rows(0, 4, 0)), down)
        assertEquals(Sight.NONE, watch.sight(Observed(tree(rows(0, 4, 0)))))
        assertEquals(Sight.NEAR, watch.sight(Observed(tree(rows(0, 5, 100)))))
        assertEquals(Sight.WHOLE, watch.sight(Observed(tree(rows(1, 5, 200)))))
    }

    @Test fun `다 보고 아니라고 판정한 아이템은 시맨틱을 다시 읽지 않는다`() {
        val watch = ScrollUntil.watch(ScrollUntil.Target.Text("없는 칸"), tree(rows(0, 4, 0)), down)
        val seen = Observed(lists = listOf(state(rows(1, 5, 200))))
        assertEquals(Source.SEMANTICS, watch.needs(seen))
        watch.sight(Observed(tree(rows(1, 5, 200))))
        assertNull(watch.needs(seen))
        assertEquals(Sight.NONE, watch.sight(seen))
    }

    @Test fun `목록 안 소스 줄 #N 은 목록 순번으로 목록 상태만 보고 찾는다`() {
        val before = rows(0, 4, 0)
        val nodes = before.map { ViewNode("Text", "Rows.kt", 9, 0, it.y, 1000, it.y + 200) }
        val lists = listOf(LazyList(0, 0, 1000, 1000, true, 100, before.map { LazyItem(it.index, it.index, 0, it.y, 1000, it.y + 200) }))
        val watch = ScrollUntil.watch(ScrollUntil.Target.Line(NodeTarget.Spec("Rows.kt", 9, 8)), tree(before, nodes, lists), down)
        val seen = Observed(lists = listOf(state(rows(4, 8, 900))))
        assertEquals(Source.LISTS, watch.needs(Observed()))
        assertNull(watch.needs(seen))
        assertEquals(Sight.WHOLE, watch.sight(seen))
        val found = watch.found(tree(rows(4, 8, 900)))!!.item
        assertEquals(7, found.index)
        assertEquals("Rows.kt:9#8", found.at)
        assertEquals("8번", found.semantics?.text)
    }

    @Test fun `줄의 목록이 굴리는 목록이 아니면 #N 을 굴리는 목록의 순번으로 읽지 않는다`() {
        val before = rows(0, 4, 0)
        val inner = LazyList(0, 200, 1000, 400, false, 30, (0 until 4).map { LazyItem(it, it, it * 250, 200, it * 250 + 250, 400) })
        val nodes = (0 until 4).map { ViewNode("Chip", "Rows.kt", 20, it * 250, 200, it * 250 + 250, 400) }
        val watch = ScrollUntil.watch(ScrollUntil.Target.Line(NodeTarget.Spec("Rows.kt", 20, 3)), tree(before, nodes, listOf(inner)), down)
        assertEquals(Source.TREE, watch.needs(Observed()))
    }

    @Test fun `목록 밖 글자(머리글)는 전체 트리로 본다`() {
        val header = SemanticNode(0, 0, 1000, 100, Semantics(text = "합계"))
        val shown = tree(rows(0, 3, -200)).let { it.copy(semantics = it.semantics + header) }
        assertEquals(Sight.NONE, ScrollUntil.watch(ScrollUntil.Target.Text("합계"), shown, down).sight(Observed(shown)))
        val whole = ScrollUntil.whole(ScrollUntil.Target.Text("합계"), down)
        assertEquals(Sight.WHOLE, whole.sight(Observed(shown)))
        assertEquals("합계", whole.found(shown)?.item?.semantics?.text)
    }

    @Test fun `여럿 맞으면 굴리는 방향에서 먼저 들어온 것이다`() {
        val items = rows(10, 14, 2000)
        val semantics = items.map { SemanticNode(0, it.y, 1000, it.y + 200, Semantics(text = "칸 ${it.index}")) }
        val shown = LiveTree(1000, 1000, emptyList(), states = listOf(state(items)), semantics = semantics)
        val forward = ScrollUntil.watch(ScrollUntil.Target.Text("칸 1"), shown, down).found(shown)!!.item
        assertEquals(10, forward.index)
        val backward = ScrollUntil.watch(ScrollUntil.Target.Text("칸 1"), shown, down.copy(forward = false)).found(shown)!!.item
        assertEquals(14, backward.index)
    }

    @Test fun `목록 상태가 없으면 시맨틱 노드의 잘리지 않은 크기로 다 보임을 잰다`() {
        val away = LiveTree(1000, 1000, emptyList(), semantics = listOf(SemanticNode(0, 900, 1000, 1000, Semantics(text = "26번"))))
        val cut = SemanticNode(0, 900, 1000, 1000, Semantics(text = "27번"), fullWidth = 1000, fullHeight = 200)
        val shown = LiveTree(1000, 1000, emptyList(), semantics = listOf(cut))
        val watch = ScrollUntil.watch(ScrollUntil.Target.Text("27번"), shown, down)
        assertEquals(Source.SEMANTICS, watch.needs(Observed()))
        assertEquals(Sight.NONE, watch.sight(Observed(away)))
        assertEquals(Sight.NEAR, watch.sight(Observed(shown)))
        val whole = LiveTree(1000, 1000, emptyList(), semantics = listOf(SemanticNode(0, 700, 1000, 900, Semantics(text = "27번"))))
        assertEquals(Sight.WHOLE, watch.sight(Observed(whole)))
    }

    @Test fun `목록 밖 소스 줄은 트리에서 화면 밖 · 일부 · 전부를 가린다`() {
        fun at(top: Int) = LiveTree(1000, 1000, listOf(ViewNode("Text", "Col.kt", 5, 0, top, 1000, top + 200)))
        val watch = ScrollUntil.watch(ScrollUntil.Target.Line(NodeTarget.Spec("Col.kt", 5, null)), at(1200), down)
        assertEquals(listOf(Sight.NONE, Sight.NEAR, Sight.WHOLE), listOf(1200, 900, 800).map { watch.sight(Observed(at(it))) })
    }

    @Test fun `목록 밖 소스 줄은 화면 밖까지 센 읽는 순서이고, found 의 at 은 touch 의 화면 안 순서다`() {
        val col = (0 until 10).map { ViewNode("Text", "Col.kt", 5, 0, it * 200 - 600, 1000, it * 200 - 400, screen) }
        val shown = LiveTree(1000, 1000, col)
        val watch = ScrollUntil.watch(ScrollUntil.Target.Line(NodeTarget.Spec("Col.kt", 5, 5)), shown, down)
        assertEquals(Sight.WHOLE, watch.sight(Observed(shown)))
        val found = watch.found(shown)!!.item
        assertEquals(listOf(0, 200, 1000, 400), found.box)
        assertEquals("Col.kt:5#2", found.at)
    }

    private fun said(text: String, top: Int, window: Int = 0) = SemanticNode(0, top, 500, top + 100, Semantics(text = text), window = window)

    @Test fun `같은 글자가 팝업과 뒤 화면에 있으면 자리와 상관없이 팝업 것을 먼저 답한다`() {
        val shown = LiveTree(1000, 1000, emptyList(), semantics = listOf(said("확인", 100), said("확인", 700, window = 1)))
        val match = ScrollUntil.whole(ScrollUntil.Target.Text("확인"), down).found(shown)!!
        assertEquals(listOf(0, 700, 500, 800), match.item.box)
        assertTrue(match.above)
        assertEquals(100, ScrollUntil.whole(ScrollUntil.Target.Text("확인"), down).found(shown.copy(semantics = shown.semantics.take(1)))!!.item.box!![1])
    }

    @Test fun `목록 칸에는 그 위에 뜬 팝업의 글자가 섞이지 않고, 팝업의 글자는 따로 찾는다`() {
        val shown = LiveTree(1000, 1000, emptyList(), states = listOf(state(rows(0, 4, 0))), semantics = listOf(said("1번", 50), said("알림", 50, window = 1)))
        assertEquals(Sight.NONE, ScrollUntil.watch(ScrollUntil.Target.Text("알림"), shown, down).sight(Observed(shown)))
        assertEquals("1번", ScrollUntil.watch(ScrollUntil.Target.Text("1번"), shown, down).found(shown)!!.item.semantics?.text)
        val found = Scrolling.Seek(ScrollUntil.Target.Text("알림"), shown, down).found(shown) { true }!!
        assertEquals("알림" to null, found.item.semantics?.text to found.item.index)
    }

    @Test fun `목록의 칸과 팝업에 같은 글자가 있어도 팝업 것을 답한다`() {
        val shown = LiveTree(1000, 1000, emptyList(), states = listOf(state(rows(0, 4, 0))), semantics = listOf(said("확인", 50), said("확인", 700, window = 1)))
        assertEquals(700, Scrolling.Seek(ScrollUntil.Target.Text("확인"), shown, down).found(shown) { true }!!.item.box!![1])
    }

    @Test fun `팝업을 굴리면 뒤 화면의 목록이 아니라 팝업의 목록에서 찾는다`() {
        val back = state(rows(0, 4, 0))
        val front = back.copy(id = 9, window = 1)
        val shown = LiveTree(1000, 1000, emptyList(), states = listOf(back, front), semantics = listOf(said("뒤", 50), said("앞", 50, window = 1)))
        val pane = down.copy(window = 1)
        assertEquals("앞", ScrollUntil.watch(ScrollUntil.Target.Text("앞"), shown, pane).found(shown)!!.item.semantics?.text)
        assertEquals(9, ScrollReport.pickList(shown, shown, pane.copy(moved = false))!!.id)
    }
}
