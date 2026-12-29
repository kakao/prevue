package prevue.application.domain.rule

import prevue.application.domain.model.ListItem
import prevue.application.domain.model.ListState
import prevue.application.domain.model.LiveTree
import prevue.application.domain.model.SemanticNode
import prevue.application.domain.model.GoneItem

class ScrollPassed(val before: LiveTree, private val pane: ScrollReport.Pane) {
    private class Seen(val item: GoneItem, val shown: Double)

    private val lists = HashMap<Int, LinkedHashMap<Any, Seen>>()
    private val semantic = LinkedHashMap<Int, SemanticNode>()
    private val noList = ScrollReport.pickList(before, before, pane.copy(moved = false)) == null

    fun needs(seen: ScrollUntil.Observed): ScrollUntil.Source? {
        val states = seen.lists ?: return ScrollUntil.Source.LISTS
        val open = seen.semantics == null && (noList || along(states).any { ScrollReport.origin(it, pane.frame) != null && fuller(it).isNotEmpty() })
        return ScrollUntil.Source.SEMANTICS.takeIf { open }
    }

    fun sample(seen: ScrollUntil.Observed) {
        val nodes by lazy { checkNotNull(seen.semantics) }
        for (state in along(checkNotNull(seen.lists))) {
            val origin = ScrollReport.origin(state, pane.frame)
            val fuller = fuller(state)
            val kept = lists.getOrPut(state.id) { LinkedHashMap() }
            for (item in ordered(fuller.keys)) {
                val semantics = origin?.let { ScrollReport.within(nodes, ScrollReport.screen(it, item)) }
                kept[ScrollReport.identity(item)] = Seen(GoneItem(item.index, item.key, semantics), fuller.getValue(item))
            }
        }
        if (!noList) return
        val shown = ScrollReport.seen(nodes, pane)
        for (node in if (pane.forward) shown else shown.asReversed()) node.id?.let { semantic.putIfAbsent(it, node) }
    }

    private fun along(states: List<ListState>) = states.filter { it.vertical == pane.vertical }

    private fun fuller(state: ListState): Map<ListItem, Double> {
        val origin = ScrollReport.origin(state, pane.frame)
        val kept = lists[state.id].orEmpty()
        return state.items.associateWith { ScrollReport.shown(state, origin, it, pane) }.filter { (item, shown) ->
            shown > 0 && kept[ScrollReport.identity(item)].let { it == null || (it.shown < 1.0 && shown > it.shown) }
        }
    }

    fun items(list: Int): Map<Any, GoneItem> = lists[list].orEmpty().mapValues { it.value.item }

    fun nodes(): List<SemanticNode> = semantic.values.toList()

    private fun ordered(items: Collection<ListItem>) = if (pane.forward) items.sortedBy { it.index } else items.sortedByDescending { it.index }
}
