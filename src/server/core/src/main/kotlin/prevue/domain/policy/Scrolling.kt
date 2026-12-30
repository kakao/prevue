package prevue.domain.policy

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.roundToInt
import prevue.domain.model.ActionOutcome
import prevue.domain.model.Container
import prevue.domain.model.LiveTree
import prevue.domain.model.Miss
import prevue.domain.model.Popup
import prevue.domain.model.ViewNode

object Scrolling {
    const val PAGE = 0.8
    const val WHEEL = 200
    const val MAX_SCREENS = 10.0

    fun screens(asked: Double?, seeking: Boolean): Double = asked ?: if (seeking) MAX_SCREENS else 1.0

    sealed interface Picked {
        data class Found(val container: Container, val frame: List<Int> = container.box, val window: Int = 0, val node: ViewNode? = null) : Picked
        data class Missed(val miss: Miss) : Picked
    }

    fun pick(at: String?, spec: NodeTarget.Spec?, horizontal: Boolean, tree: LiveTree, front: Popup? = null): Picked {
        val axis = if (horizontal) "horizontal" else "vertical"
        if (at == null || spec == null) return Picked.Found(Container(null, front?.let { within(it.box, tree) } ?: screen(tree), axis), window = front?.id ?: 0)
        val all = NodeTarget.candidates(tree.nodes, spec)
        val seen = all.filter { NodeTarget.visible(it, tree) }
        return when (val pick = NodeTarget.pick(seen, spec.nth)) {
            is NodeTarget.Pick.Hit ->
                Picked.Found(Container(spec.toString(), NodeTarget.visibleBox(pick.node, tree), axis), pick.node.sameBox, pick.node.window, pick.node)
            is NodeTarget.Pick.Choose -> Picked.Missed(Miss.Choose(at, pick.numbered))
            is NodeTarget.Pick.NoSuch -> Picked.Missed(Miss.NoSuch(at, pick.nth, pick.numbered))
            is NodeTarget.Pick.Away, NodeTarget.Pick.Missing ->
                Picked.Missed(if (all.isEmpty()) Miss.Missing(at) else Miss.OffScreen(at, NodeTarget.inReadingOrder(all)))
        }
    }

    private fun screen(tree: LiveTree): List<Int> = listOf(0, 0, tree.width, tree.height)

    private fun within(box: List<Int>, tree: LiveTree): List<Int> =
        listOf(maxOf(box[0], 0), maxOf(box[1], 0), minOf(box[2], tree.width), minOf(box[3], tree.height))

    data class Roll(val x: Int, val y: Int, val dx: Float, val dy: Float, val pieces: Int)

    fun roll(box: List<Int>, amount: Double, horizontal: Boolean): Roll {
        val (left, top, right, bottom) = box
        val distance = (amount.coerceIn(-MAX_SCREENS, MAX_SCREENS) * (if (horizontal) right - left else bottom - top) * PAGE).roundToInt()
        val (dx, dy) = if (horizontal) distance.toFloat() to 0f else 0f to distance.toFloat()
        return Roll((left + right) / 2, (top + bottom) / 2, dx, dy, piecesOf(abs(distance).toDouble()))
    }

    class Course(val pane: ScrollReport.Pane, val around: ScrollReport.Pane, val roll: Roll)

    fun course(picked: Picked.Found, amount: Double, horizontal: Boolean, tree: LiveTree): Course {
        val box = picked.container.box
        val pane = ScrollReport.Pane(box, !horizontal, amount > 0, picked.frame, window = picked.window)
        val around = if (picked.node == null) pane.copy(box = screen(tree), frame = screen(tree)) else pane
        return Course(pane, around, roll(box, amount, horizontal))
    }

    fun piecesOf(px: Double): Int = maxOf(1, ceil(px / WHEEL).toInt())

    fun moved(before: LiveTree, after: LiveTree, box: List<Int>, window: Int = 0): Boolean {
        fun <T> differs(read: (LiveTree, List<Int>, Int) -> T) = read(before, box, window) != read(after, box, window)
        return differs(::boxesIn) || differs(::shownItems) || differs(::contentIn)
    }

    private fun boxesIn(tree: LiveTree, box: List<Int>, window: Int): List<List<Int>> {
        val (left, top, right, bottom) = box
        return tree.nodes.filter { it.window == window && it.right > left && it.left < right && it.bottom > top && it.top < bottom }.map(ViewNode::sameBox)
    }

    private fun shownItems(tree: LiveTree, box: List<Int>, window: Int): Map<Int, List<Int>> =
        tree.states.filter { state -> state.window == window && (ScrollReport.viewport(state, box)?.let { overlaps(it, box) } ?: true) }
            .associate { state -> state.id to state.items.map { it.index } }

    private fun contentIn(tree: LiveTree, box: List<Int>, window: Int): List<Pair<String?, String?>> =
        tree.semantics.filter { it.window == window && overlaps(listOf(it.left, it.top, it.right, it.bottom), box) }
            .map { it.semantics.text to it.semantics.contentDescription }

    private fun overlaps(one: List<Int>, other: List<Int>): Boolean = one[2] > other[0] && one[0] < other[2] && one[3] > other[1] && one[1] < other[3]

    class Seek(target: ScrollUntil.Target, before: LiveTree, pane: ScrollReport.Pane, around: ScrollReport.Pane = pane) {
        private val watch = ScrollUntil.watch(target, before, pane)
        private val full = ScrollUntil.whole(target, around)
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

        fun found(after: LiveTree, ours: (String) -> Boolean): ScrollUntil.Match? {
            val anywhere = full.found(after, ours)
            return anywhere?.takeIf { it.above && it.whole } ?: watch.found(after, ours) ?: anywhere
        }
    }
}
