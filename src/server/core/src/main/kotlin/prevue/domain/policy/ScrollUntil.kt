package prevue.domain.policy

import kotlin.math.roundToInt
import prevue.domain.model.LazyList
import prevue.domain.model.ListItem
import prevue.domain.model.ListState
import prevue.domain.model.LiveTree
import prevue.domain.model.SemanticNode
import prevue.domain.model.Semantics
import prevue.domain.model.SeenItem

object ScrollUntil {
    sealed interface Target {
        data class Line(val spec: NodeTarget.Spec) : Target
        data class Text(val text: String) : Target
    }

    enum class Sight { NONE, NEAR, WHOLE }

    fun parse(arg: String): Target? = when {
        arg.isBlank() -> null
        else -> NodeTarget.parse(arg)?.let { Target.Line(it) } ?: Target.Text(arg)
    }

    fun says(semantics: Semantics?, text: String): Boolean = semantics != null && listOfNotNull(semantics.text, semantics.contentDescription).any { text in it }

    fun whole(shown: Double, size: Int, viewport: Int): Boolean = size > 0 && shown >= minOf(1.0, viewport.toDouble() / size) - SLACK

    enum class Source { LISTS, SEMANTICS, TREE }

    data class Observed(val lists: List<ListState>? = null, val semantics: List<SemanticNode>? = null, val tree: LiveTree? = null) {
        constructor(tree: LiveTree) : this(tree.states, tree.semantics, tree)
    }

    data class Match(val item: SeenItem, val whole: Boolean, val above: Boolean = false)

    sealed interface Watch {
        val span: Int
        fun needs(seen: Observed): Source?
        fun sight(seen: Observed): Sight
        fun found(after: LiveTree, ours: (String) -> Boolean = { true }): Match?
    }

    fun watch(target: Target, before: LiveTree, pane: ScrollReport.Pane): Watch {
        val list = ScrollReport.pickList(before, before, pane.copy(moved = false))
        val origin = list?.let { ScrollReport.origin(it, pane.frame) }
        if (list == null || origin == null) return whole(target, pane)
        return when (target) {
            is Target.Text -> InList(list, origin, pane, Want.Text(target.text))
            is Target.Line -> {
                val nth = target.spec.nth
                val home = NodeTarget.number(NodeTarget.candidates(before.nodes, target.spec), before.lists).list
                if (nth != null && home != null && same(home, list, origin)) InList(list, origin, pane, Want.Index(nth - 1, target.spec))
                else ByLook(target.spec, pane)
            }
        }
    }

    fun whole(target: Target, pane: ScrollReport.Pane): Watch = when (target) {
        is Target.Text -> BySemantics(target.text, pane)
        is Target.Line -> ByLook(target.spec, pane)
    }

    private fun same(home: LazyList, list: ListState, origin: Pair<Int, Int>): Boolean {
        val (x, y) = origin
        val (left, top) = if (list.vertical) x to y + list.start else x + list.start to y
        return home.window == list.window && home.vertical == list.vertical && home.total == list.total && home.left == left && home.top == top
    }

    private fun sight(near: Boolean, whole: Boolean) = when {
        whole -> Sight.WHOLE
        near -> Sight.NEAR
        else -> Sight.NONE
    }

    private sealed interface Want {
        data class Index(val index: Int, val spec: NodeTarget.Spec) : Want
        data class Text(val text: String) : Want
    }

    private class InList(list: ListState, val origin: Pair<Int, Int>, val pane: ScrollReport.Pane, val want: Want) : Watch {
        private val id = list.id
        private val settled = HashMap<Any, Boolean>()
        override val span = minOf(if (list.vertical) list.height else list.width, main(pane.box, pane.vertical))

        override fun needs(seen: Observed): Source? {
            val lists = seen.lists ?: return Source.LISTS
            val open = want is Want.Text && seen.semantics == null &&
                lists.firstOrNull { it.id == id }?.let(::inView).orEmpty().any { ScrollReport.identity(it) !in settled }
            return Source.SEMANTICS.takeIf { open }
        }

        override fun sight(seen: Observed): Sight {
            val state = checkNotNull(seen.lists).firstOrNull { it.id == id } ?: return Sight.NONE
            val items = inView(state)
            val hits = when (want) {
                is Want.Index -> items.filter { it.index == want.index }
                is Want.Text -> {
                    val nodes by lazy { checkNotNull(seen.semantics) }
                    items.filter { item ->
                        val id = ScrollReport.identity(item)
                        settled[id] ?: says(ScrollReport.within(nodes, ScrollReport.screen(origin, item), pane.window), want.text).also { hit ->
                            if (hit || full(state, origin, item)) settled[id] = hit
                        }
                    }
                }
            }
            return sight(hits.isNotEmpty(), hits.any { full(state, origin, it) })
        }

        override fun found(after: LiveTree, ours: (String) -> Boolean): Match? {
            val state = after.states.firstOrNull { it.id == id } ?: return null
            val corner = ScrollReport.origin(state, pane.frame) ?: origin
            val match = state.items.filter { shown(state, corner, it) > 0 }.filter { item ->
                when (want) {
                    is Want.Index -> item.index == want.index
                    is Want.Text -> says(ScrollReport.within(after.semantics, ScrollReport.screen(corner, item), pane.window), want.text)
                }
            }
            val ordered = if (pane.forward) match.sortedBy { it.index } else match.sortedByDescending { it.index }
            val pick = ordered.firstOrNull { full(state, corner, it) } ?: ordered.firstOrNull() ?: return null
            val box = ScrollReport.screen(corner, pick)
            val at = when (want) {
                is Want.Index -> want.spec.toString()
                is Want.Text -> ScrollReport.at(after, box, ours, pane.window)
            }
            val item = SeenItem(pick.index, pick.key, box, round(shown(state, corner, pick)), at, ScrollReport.within(after.semantics, box, pane.window))
            return Match(item, full(state, corner, pick))
        }

        private fun inView(state: ListState) = state.items.filter { shown(state, origin, it) > 0 }

        private fun shown(state: ListState, corner: Pair<Int, Int>, item: ListItem) =
            minOf(ScrollReport.visible(state, item), ScrollReport.inPane(ScrollReport.screen(corner, item), pane.box, state.vertical))

        private fun full(state: ListState, corner: Pair<Int, Int>, item: ListItem): Boolean {
            val size = if (state.vertical) item.height else item.width
            val viewport = minOf(if (state.vertical) state.height else state.width, main(pane.box, state.vertical))
            return whole(shown(state, corner, item), size, viewport)
        }
    }

    private class BySemantics(val text: String, val pane: ScrollReport.Pane) : Watch {
        override val span = main(pane.box, pane.vertical)

        override fun needs(seen: Observed): Source? = Source.SEMANTICS.takeIf { seen.semantics == null }

        override fun sight(seen: Observed): Sight {
            val hits = hits(checkNotNull(seen.semantics))
            return sight(hits.isNotEmpty(), hits.any(::full))
        }

        override fun found(after: LiveTree, ours: (String) -> Boolean): Match? {
            val ordered = ordered(hits(after.semantics), pane) { listOf(it.left, it.top, it.right, it.bottom) }.sortedByDescending { it.window }
            val pick = ordered.firstOrNull(::full) ?: ordered.firstOrNull() ?: return null
            val box = listOf(pick.left, pick.top, pick.right, pick.bottom)
            val item = SeenItem(null, null, box, round(shown(pick)), ScrollReport.at(after, box, ours, pick.window), pick.semantics)
            return Match(item, full(pick), above = pick.window > pane.window)
        }

        private fun hits(nodes: List<SemanticNode>) = nodes.filter { node ->
            says(node.semantics, text) && shown(node) > 0 &&
                !(node.left <= pane.box[0] && node.top <= pane.box[1] && node.right >= pane.box[2] && node.bottom >= pane.box[3])
        }

        private fun size(node: SemanticNode) = if (pane.vertical) node.fullHeight else node.fullWidth

        private fun shown(node: SemanticNode): Double {
            val box = listOf(node.left, node.top, node.right, node.bottom)
            val clipped = ScrollReport.inPane(box, pane.box, pane.vertical) * main(box, pane.vertical)
            return if (size(node) <= 0) 0.0 else minOf(1.0, clipped / size(node))
        }

        private fun full(node: SemanticNode) = whole(shown(node), size(node), main(pane.box, pane.vertical))
    }

    private class ByLook(val spec: NodeTarget.Spec, val pane: ScrollReport.Pane) : Watch {
        override val span = main(pane.box, pane.vertical)

        override fun needs(seen: Observed): Source? = Source.TREE.takeIf { seen.tree == null }

        override fun sight(seen: Observed): Sight {
            val tree = checkNotNull(seen.tree)
            val all = pool(tree)
            return sight(all.isNotEmpty(), all.any { NodeTarget.shown(it.node, tree) })
        }

        override fun found(after: LiveTree, ours: (String) -> Boolean): Match? {
            val all = pool(after)
            val ordered = ordered(all.map { it.node }, pane) { it.sameBox }
            val node = ordered.firstOrNull { NodeTarget.shown(it, after) } ?: ordered.firstOrNull() ?: return null
            val numbered = all.first { it.node === node }
            val inList = NodeTarget.number(NodeTarget.candidates(after.nodes, spec), after.lists).list != null
            val seen = NodeTarget.visibleBox(node, after)
            val shown = main(seen, pane.vertical).coerceAtLeast(0).toDouble() / main(node.sameBox, pane.vertical).coerceAtLeast(1)
            val item = SeenItem(
                if (inList) numbered.n - 1 else null, null, node.sameBox, round(minOf(1.0, shown)),
                ScrollReport.touchAt(after, node.sameBox, spec), ScrollReport.within(after.semantics, node.sameBox, node.window),
            )
            return Match(item, NodeTarget.shown(node, after))
        }

        private fun pool(tree: LiveTree) =
            NodeTarget.number(NodeTarget.candidates(tree.nodes, spec), tree.lists).all
                .filter { (spec.nth == null || it.n == spec.nth) && NodeTarget.visible(it.node, tree) }
    }

    private fun <T> ordered(all: List<T>, pane: ScrollReport.Pane, box: (T) -> List<Int>): List<T> {
        val by = compareBy<T>({ if (pane.vertical) box(it)[1] else box(it)[0] }, { if (pane.vertical) box(it)[0] else box(it)[1] })
        return all.sortedWith(if (pane.forward) by else by.reversed())
    }

    private fun main(box: List<Int>, vertical: Boolean) = if (vertical) box[3] - box[1] else box[2] - box[0]

    private fun round(share: Double) = (share * 100).roundToInt() / 100.0

    private const val SLACK = 0.01
}
