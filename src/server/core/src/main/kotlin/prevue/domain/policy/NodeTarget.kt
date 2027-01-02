package prevue.domain.policy

import kotlin.math.abs
import prevue.domain.model.LazyList
import prevue.domain.model.LiveTree
import prevue.domain.model.Numbered
import prevue.domain.model.ViewNode

object NodeTarget {
    data class Spec(val file: String, val line: Int, val nth: Int?) {
        override fun toString() = "$file:$line" + (nth?.let { "#$it" } ?: "")
    }

    sealed interface Pick {
        data class Hit(val node: ViewNode, val index: Int, val of: Int) : Pick
        data class Choose(
            val candidates: List<ViewNode>, val numbered: List<Numbered> = inReadingOrder(candidates), val mixedLists: Boolean = false, val total: Int? = null,
        ) : Pick
        data class NoSuch(
            val nth: Int, val candidates: List<ViewNode>, val numbered: List<Numbered> = inReadingOrder(candidates), val total: Int? = null,
        ) : Pick
        data object Missing : Pick
        data class Away(val nth: Int) : Pick
    }

    private val AT = Regex("""^(.+):(\d+)(?:#(\d+))?$""")
    private val WINDOWS_ROOT = Regex("""^(?:[A-Za-z]:[/\\]|\\\\)""")

    fun parse(at: String): Spec? {
        val parts = AT.matchEntire(at.trim()) ?: return null
        val line = parts.groupValues[2].toIntOrNull() ?: return null
        val nth = parts.groupValues[3].takeIf { it.isNotEmpty() }?.let { it.toIntOrNull() ?: return null }
        if (nth != null && nth < 1) return null
        val path = parts.groupValues[1]
        val name = path.substringAfterLast('/')
        return Spec(if (WINDOWS_ROOT.containsMatchIn(path)) name.substringAfterLast('\\') else name, line, nth)
    }

    fun candidates(nodes: List<ViewNode>, spec: Spec): List<ViewNode> {
        val all = nodes.filter { it.file == spec.file && it.line == spec.line && it.right > it.left && it.bottom > it.top }
        val hit = all.filter { it.name.isNotEmpty() }.ifEmpty { all }.distinctBy { it.sameBox }
        return hit.filter { inner -> hit.none { outer -> outer !== inner && outer.contains(inner) } }
            .sortedWith(compareBy({ it.top }, { it.left }))
    }

    class Numbering(val all: List<Numbered>, val list: LazyList?, val mixed: Boolean) {
        val inList: Boolean get() = list != null || mixed
    }

    fun inReadingOrder(nodes: List<ViewNode>) = nodes.mapIndexed { i, node -> Numbered(node, i + 1) }

    fun number(candidates: List<ViewNode>, lists: List<LazyList>): Numbering {
        val homes = candidates.map { home(it, lists) }
        if (candidates.isEmpty() || homes.any { it == null }) return Numbering(inReadingOrder(candidates), null, false)
        val numbered = candidates.zip(homes) { node, list -> Numbered(node, itemOf(node, list!!) + 1) }
        if (homes.distinct().size > 1) return Numbering(numbered, null, true)
        if (numbered.map { it.n }.distinct().size < numbered.size) return Numbering(inReadingOrder(candidates), null, false)
        return Numbering(numbered.sortedBy { it.n }, homes[0], false)
    }

    fun pickIn(numbering: Numbering, nth: Int?): Pick {
        val list = numbering.list
        val of = list?.total ?: numbering.all.size
        return when {
            numbering.all.isEmpty() -> Pick.Missing
            numbering.mixed -> Pick.Choose(numbering.all.map { it.node }, numbering.all, mixedLists = true)
            nth != null -> numbering.all.firstOrNull { it.n == nth }?.let { Pick.Hit(it.node, nth, of) }
                ?: if (list != null && nth <= list.total) Pick.Away(nth) else Pick.NoSuch(nth, numbering.all.map { it.node }, numbering.all, list?.total)
            numbering.all.size == 1 -> Pick.Hit(numbering.all[0].node, numbering.all[0].n, of)
            else -> Pick.Choose(numbering.all.map { it.node }, numbering.all, total = list?.total)
        }
    }

    private fun center(node: ViewNode) = (node.left + node.right) / 2 to (node.top + node.bottom) / 2

    private fun home(node: ViewNode, lists: List<LazyList>): LazyList? {
        val (x, y) = center(node)
        return lists.filter { list -> list.window == node.window && list.items.any { it.has(x, y) } && !wraps(node, list) }.minByOrNull { it.area }
    }

    private fun wraps(node: ViewNode, list: LazyList): Boolean =
        node.left <= list.left && node.top <= list.top && node.right >= list.right && node.bottom >= list.bottom &&
            list.items.none { it.left <= node.left && it.top <= node.top && it.right >= node.right && it.bottom >= node.bottom }

    private fun itemOf(node: ViewNode, list: LazyList): Int {
        val (x, y) = center(node)
        return (list.items.firstOrNull { it.has(x, y) } ?: list.items.minBy { abs((it.left + it.right) / 2 - x) + abs((it.top + it.bottom) / 2 - y) }).index
    }

    fun pick(candidates: List<ViewNode>, nth: Int?): Pick = when {
        candidates.isEmpty() -> Pick.Missing
        nth != null -> candidates.getOrNull(nth - 1)?.let { Pick.Hit(it, nth, candidates.size) } ?: Pick.NoSuch(nth, candidates)
        candidates.size == 1 -> Pick.Hit(candidates[0], 1, 1)
        else -> Pick.Choose(candidates)
    }

    fun visible(node: ViewNode, tree: LiveTree): Boolean {
        val (left, top, right, bottom) = viewport(node, tree)
        return right > left && bottom > top && node.right > left && node.bottom > top && node.left < right && node.top < bottom
    }

    fun shown(node: ViewNode, tree: LiveTree): Boolean {
        val (left, top, right, bottom) = viewport(node, tree)
        fun axis(start: Int, end: Int, lo: Int, hi: Int) = if (end - start >= hi - lo) start <= lo && end >= hi else start >= lo && end <= hi
        return axis(node.left, node.right, left, right) && axis(node.top, node.bottom, top, bottom)
    }

    fun point(node: ViewNode, tree: LiveTree): Pair<Int, Int> {
        val (left, top, right, bottom) = viewport(node, tree)
        return ((maxOf(node.left, left) + minOf(node.right, right)) / 2) to ((maxOf(node.top, top) + minOf(node.bottom, bottom)) / 2)
    }

    fun visibleBox(node: ViewNode, tree: LiveTree): List<Int> {
        val (left, top, right, bottom) = viewport(node, tree)
        return listOf(maxOf(node.left, left), maxOf(node.top, top), minOf(node.right, right), minOf(node.bottom, bottom))
    }

    private fun viewport(node: ViewNode, tree: LiveTree): List<Int> {
        val ancestors = node.ancestorsBox ?: return listOf(0, 0, tree.width, tree.height)
        return listOf(maxOf(ancestors[0], 0), maxOf(ancestors[1], 0), minOf(ancestors[2], tree.width), minOf(ancestors[3], tree.height))
    }
}
