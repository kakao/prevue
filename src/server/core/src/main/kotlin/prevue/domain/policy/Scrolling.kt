package prevue.domain.policy

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.roundToInt
import prevue.domain.model.ActionOutcome
import prevue.domain.model.Container
import prevue.domain.model.LiveTree
import prevue.domain.model.Miss
import prevue.domain.model.ViewNode

object Scrolling {
    const val PAGE = 0.8
    const val WHEEL = 200
    const val MAX_SCREENS = 10.0

    fun screens(asked: Double?, seeking: Boolean): Double = asked ?: if (seeking) MAX_SCREENS else 1.0

    sealed interface Picked {
        data class Found(val container: Container, val frame: List<Int> = container.box) : Picked
        data class Missed(val miss: Miss) : Picked
    }

    fun pick(at: String?, spec: NodeTarget.Spec?, horizontal: Boolean, tree: LiveTree): Picked {
        val axis = if (horizontal) "horizontal" else "vertical"
        if (at == null || spec == null) return Picked.Found(Container(null, listOf(0, 0, tree.width, tree.height), axis))
        val all = NodeTarget.candidates(tree.nodes, spec)
        val seen = all.filter { NodeTarget.visible(it, tree) }
        return when (val pick = NodeTarget.pick(seen, spec.nth)) {
            is NodeTarget.Pick.Hit -> Picked.Found(Container(spec.toString(), NodeTarget.visibleBox(pick.node, tree), axis), pick.node.sameBox)
            is NodeTarget.Pick.Choose -> Picked.Missed(Miss.Choose(at, pick.numbered))
            is NodeTarget.Pick.NoSuch -> Picked.Missed(Miss.NoSuch(at, pick.nth, pick.numbered))
            is NodeTarget.Pick.Away, NodeTarget.Pick.Missing ->
                Picked.Missed(if (all.isEmpty()) Miss.Missing(at) else Miss.OffScreen(at, NodeTarget.inReadingOrder(all)))
        }
    }

    data class Roll(val x: Int, val y: Int, val dx: Float, val dy: Float, val pieces: Int)

    fun roll(box: List<Int>, amount: Double, horizontal: Boolean): Roll {
        val (l, top, r, b) = box
        val d = (amount.coerceIn(-MAX_SCREENS, MAX_SCREENS) * (if (horizontal) r - l else b - top) * PAGE).roundToInt()
        val (dx, dy) = if (horizontal) d.toFloat() to 0f else 0f to d.toFloat()
        return Roll((l + r) / 2, (top + b) / 2, dx, dy, piecesOf(abs(d).toDouble()))
    }

    fun piecesOf(px: Double): Int = maxOf(1, ceil(px / WHEEL).toInt())

    fun moved(before: LiveTree, after: LiveTree, box: List<Int>): Boolean =
        boxesIn(before, box) != boxesIn(after, box) || shownItems(before, box) != shownItems(after, box) || contentIn(before, box) != contentIn(after, box)

    private fun boxesIn(tree: LiveTree, box: List<Int>): List<List<Int>> {
        val (l, top, r, b) = box
        return tree.nodes.filter { it.right > l && it.left < r && it.bottom > top && it.top < b }.map(ViewNode::sameBox)
    }

    private fun shownItems(tree: LiveTree, box: List<Int>): Map<Int, List<Int>> =
        tree.states.filter { s -> ScrollReport.viewport(s, box)?.let { overlaps(it, box) } ?: true }.associate { s -> s.id to s.items.map { it.index } }

    private fun contentIn(tree: LiveTree, box: List<Int>): List<Pair<String?, String?>> =
        tree.semantics.filter { overlaps(listOf(it.left, it.top, it.right, it.bottom), box) }.map { it.semantics.text to it.semantics.contentDescription }

    private fun overlaps(a: List<Int>, b: List<Int>): Boolean = a[2] > b[0] && a[0] < b[2] && a[3] > b[1] && a[1] < b[3]

    class Seek(target: ScrollUntil.Target, before: LiveTree, pane: ScrollReport.Pane) {
        private val watch = ScrollUntil.watch(target, before, pane)
        private val full = ScrollUntil.whole(target, pane)
        private val screen = piecesOf(watch.span * PAGE)
        private var near = watch.sight(ScrollUntil.Observed(before)) == ScrollUntil.Sight.NEAR
        private var piece = 0
        var whole: Boolean = full.sight(ScrollUntil.Observed(before)) == ScrollUntil.Sight.WHOLE
            private set

        val observed: ActionOutcome get() = if (whole) ActionOutcome.SUCCEEDED else ActionOutcome.UNKNOWN

        fun due(): Boolean {
            piece++
            return near || piece % screen == 0
        }

        fun needs(seen: ScrollUntil.Observed): ScrollUntil.Source? = watch.needs(seen)

        fun stops(seen: ScrollUntil.Observed): Boolean {
            val sight = watch.sight(seen)
            if (sight == ScrollUntil.Sight.NEAR) near = true
            whole = sight == ScrollUntil.Sight.WHOLE
            return whole
        }

        fun found(after: LiveTree, ours: (String) -> Boolean): ScrollUntil.Match? = watch.found(after, ours) ?: full.found(after, ours)
    }
}
