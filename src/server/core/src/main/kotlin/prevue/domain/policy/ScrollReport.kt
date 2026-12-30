package prevue.domain.policy

import kotlin.math.roundToInt
import prevue.domain.model.ListItem
import prevue.domain.model.ListState
import prevue.domain.model.LiveTree
import prevue.domain.model.SemanticNode
import prevue.domain.model.Semantics
import prevue.domain.model.GoneItem
import prevue.domain.model.ListSummary
import prevue.domain.model.SeenItem

object ScrollReport {
    data class Report(val list: ListSummary?, val appeared: List<SeenItem>, val disappeared: List<GoneItem>, val passed: List<GoneItem> = emptyList())

    data class Pane(
        val box: List<Int>, val vertical: Boolean, val forward: Boolean, val frame: List<Int> = box, val moved: Boolean = true,
        val window: Int = 0,
    )

    fun of(before: LiveTree, after: LiveTree, pane: Pane, ours: (String) -> Boolean = { true }, passage: ScrollPassed? = null): Report {
        val now = pickList(before, after, pane) ?: return bySemantics(before, after, pane, ours, passage)
        val was = before.states.firstOrNull { it.id == now.id }
        val nowOrigin = origin(now, pane.frame)
        val wasOrigin = was?.let { origin(it, pane.frame) }
        fun shown(state: ListState, corner: Pair<Int, Int>?, item: ListItem) = shown(state, corner, item, pane)
        val seenNow = now.items.filter { shown(now, nowOrigin, it) > 0 }
        val seenWas = was?.items.orEmpty().filter { shown(was!!, wasOrigin, it) > 0 }
        val wasIds = seenWas.map(::identity).toSet()
        val nowIds = seenNow.map(::identity).toSet()
        val appeared = seenNow.filter { identity(it) !in wasIds }.map { item ->
            val box = nowOrigin?.let { screen(it, item) }
            val at = box?.let { at(after, it, ours, pane.window) }
            SeenItem(item.index, item.key, box, round(shown(now, nowOrigin, item)), at, box?.let { within(after.semantics, it, pane.window) })
        }
        val disappeared = seenWas.filter { identity(it) !in nowIds }.map { item ->
            GoneItem(item.index, item.key, wasOrigin?.let { within(before.semantics, screen(it, item), pane.window) })
        }
        val summary = ListSummary(now.total, seenNow.minOfOrNull { it.index }, seenNow.maxOfOrNull { it.index }, now.canForward, now.canBackward)
        val passed = passage?.items(now.id).orEmpty().filterKeys { it !in wasIds && it !in nowIds }.values.toList()
        return Report(summary, appeared, disappeared, passed)
    }

    fun shown(state: ListState, corner: Pair<Int, Int>?, item: ListItem, pane: Pane) =
        minOf(visible(state, item), corner?.let { inPane(screen(it, item), pane.box, state.vertical) } ?: 1.0)

    fun pickList(before: LiveTree, after: LiveTree, pane: Pane): ListState? {
        val axis = after.states.filter { it.vertical == pane.vertical && it.window == pane.window }
        val changed = axis.filter { state -> before.states.firstOrNull { it.id == state.id }?.let { positions(it) != positions(state) } ?: false }
        changed.singleOrNull()?.let { return it }
        val pool = changed.ifEmpty { if (pane.moved) return null else axis }
        val (cx, cy) = (pane.box[0] + pane.box[2]) / 2 to (pane.box[1] + pane.box[3]) / 2
        val under = pool.filter { state -> viewport(state, pane.frame)?.let { view -> cx in view[0] until view[2] && cy in view[1] until view[3] } ?: false }
        return under.minByOrNull { it.width.toLong() * it.height }
    }

    fun origin(state: ListState, pane: List<Int>): Pair<Int, Int>? {
        if (pane[2] - pane[0] != state.width || pane[3] - pane[1] != state.height) return state.origin
        return if (state.vertical) pane[0] to pane[1] - state.start else pane[0] - state.start to pane[1]
    }

    fun viewport(state: ListState, pane: List<Int>): List<Int>? {
        val (ox, oy) = origin(state, pane) ?: return null
        return if (state.vertical) listOf(ox, oy + state.start, ox + state.width, oy + state.start + state.height)
            else listOf(ox + state.start, oy, ox + state.start + state.width, oy + state.height)
    }

    private fun positions(state: ListState) = state.items.map { Triple(it.index, it.x, it.y) }

    fun identity(item: ListItem): Any = item.key?.let { "key" to it } ?: ("index" to item.index)

    fun visible(state: ListState, item: ListItem): Double {
        val (lo, size) = if (state.vertical) item.y to item.height else item.x to item.width
        if (size <= 0) return 0.0
        val main = if (state.vertical) state.height else state.width
        val overlap = minOf(lo + size, state.start + main) - maxOf(lo, state.start)
        return overlap.coerceIn(0, size).toDouble() / size
    }

    fun inPane(box: List<Int>, pane: List<Int>, vertical: Boolean): Double {
        val (lo, hi, min, max) = if (vertical) listOf(box[1], box[3], pane[1], pane[3]) else listOf(box[0], box[2], pane[0], pane[2])
        val crossIn = if (vertical) box[2] > pane[0] && box[0] < pane[2] else box[3] > pane[1] && box[1] < pane[3]
        if (hi <= lo || !crossIn) return 0.0
        return (minOf(hi, max) - maxOf(lo, min)).coerceIn(0, hi - lo).toDouble() / (hi - lo)
    }

    fun screen(origin: Pair<Int, Int>, item: ListItem) =
        listOf(origin.first + item.x, origin.second + item.y, origin.first + item.x + item.width, origin.second + item.y + item.height)

    private fun round(share: Double) = (share * 100).roundToInt() / 100.0

    fun at(tree: LiveTree, box: List<Int>, ours: (String) -> Boolean = { true }, window: Int = 0): String? =
        tree.nodes.filter { it.window == window && it.sameBox == box && it.line > 0 && it.name.isNotEmpty() && ours(it.file) }
            .map { NodeTarget.Spec(it.file, it.line, null) }.distinct()
            .firstNotNullOfOrNull { touchAt(tree, box, it) }

    fun touchAt(tree: LiveTree, box: List<Int>, spec: NodeTarget.Spec): String? {
        val all = NodeTarget.candidates(tree.nodes, spec)
        val numbering = NodeTarget.number(all, tree.lists)
        if (numbering.mixed) return null
        val pool = if (numbering.inList) numbering.all else NodeTarget.inReadingOrder(all.filter { NodeTarget.visible(it, tree) })
        val hit = pool.firstOrNull { it.node.sameBox == box } ?: return null
        return NodeTarget.Spec(spec.file, spec.line, null).toString() + if (pool.size > 1 || numbering.list != null) "#${hit.n}" else ""
    }

    fun within(nodes: List<SemanticNode>, box: List<Int>, window: Int): Semantics? {
        val inside = nodes.filter { it.window == window }.filter { node ->
            val cx = (node.left + node.right) / 2
            val cy = (node.top + node.bottom) / 2
            cx in box[0] until box[2] && cy in box[1] until box[3] && node.right - node.left <= box[2] - box[0] && node.bottom - node.top <= box[3] - box[1]
        }
        return merge(inside.sortedWith(compareBy({ it.top }, { it.left })).map { it.semantics })
    }

    fun merge(all: List<Semantics>): Semantics? {
        if (all.isEmpty()) return null
        fun joined(read: (Semantics) -> String?) = all.mapNotNull(read).takeIf { it.isNotEmpty() }?.joinToString("\n")
        fun <T> first(read: (Semantics) -> T?) = all.firstNotNullOfOrNull(read)
        return Semantics(
            text = joined { it.text }, contentDescription = joined { it.contentDescription },
            stateDescription = first { it.stateDescription }, editableText = first { it.editableText },
            heading = all.any { it.heading }, role = first { it.role }, testTag = first { it.testTag },
            selected = first { it.selected }, toggleableState = first { it.toggleableState },
            disabled = all.any { it.disabled }, focused = all.any { it.focused },
            progress = first { it.progress }, actions = all.flatMap { it.actions }.toSet(),
        ).takeUnless { it == Semantics() }
    }

    fun seen(nodes: List<SemanticNode>, pane: Pane): List<SemanticNode> {
        val box = pane.box
        fun covers(node: SemanticNode) = node.left <= box[0] && node.top <= box[1] && node.right >= box[2] && node.bottom >= box[3]
        return nodes.filter { node -> node.window == pane.window && part(node, pane) > 0 && !covers(node) }.sortedWith(compareBy({ it.top }, { it.left }))
    }

    private fun bySemantics(before: LiveTree, after: LiveTree, pane: Pane, ours: (String) -> Boolean, passage: ScrollPassed?): Report {
        val was = seen(before.semantics, pane)
        val now = seen(after.semantics, pane)
        val byId = (was + now).all { it.id != null }
        fun beyond(mine: List<SemanticNode>, theirs: List<SemanticNode>, takeLast: Boolean) =
            if (byId) theirs.mapTo(HashSet()) { it.id }.let { ids -> mine.filter { it.id !in ids } } else extra(mine, theirs, takeLast)
        val appeared = beyond(now, was, pane.forward).map { node ->
            val box = listOf(node.left, node.top, node.right, node.bottom)
            SeenItem(null, null, box, round(part(node, pane)), at(after, box, ours, node.window), node.semantics)
        }
        val disappeared = beyond(was, now, !pane.forward).map { GoneItem(null, null, it.semantics) }
        val shownIds = (was + now).mapNotNull { it.id }.toSet()
        val passed = passage?.nodes().orEmpty().filter { it.id !in shownIds }.map { GoneItem(null, null, it.semantics) }
        return Report(null, appeared, disappeared, passed)
    }

    private fun extra(mine: List<SemanticNode>, theirs: List<SemanticNode>, takeLast: Boolean): List<SemanticNode> {
        val counts = theirs.groupingBy { it.semantics }.eachCount()
        return mine.groupBy { it.semantics }.flatMap { (semantics, ns) ->
            val extra = ns.size - (counts[semantics] ?: 0)
            if (extra <= 0) emptyList() else if (takeLast) ns.takeLast(extra) else ns.take(extra)
        }.sortedWith(compareBy({ it.top }, { it.left }))
    }

    private fun part(node: SemanticNode, pane: Pane) = inPane(listOf(node.left, node.top, node.right, node.bottom), pane.box, pane.vertical)
}
