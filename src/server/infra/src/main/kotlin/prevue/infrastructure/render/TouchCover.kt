package prevue.infrastructure.render

import java.util.Collections
import java.util.IdentityHashMap
import prevue.application.domain.model.Cover
import prevue.application.domain.model.ViewNode

internal class TouchCover(
    private val tree: List<ComposeNode>, private val top: Any, private val placed: (Any) -> Boolean, private val parent: (Any) -> Any?,
) {
    fun over(target: ViewNode, receivers: List<Any>): Cover {
        val aimed = path { it.isAt(target) && layouts(it).isNotEmpty() } ?: return Cover.Unknown("겨냥한 노드가 지금 트리에 없다")
        val own = identities(layouts(aimed.last()))
        if (own.any { up(it).last() !== top }) return Cover.Unknown("겨냥한 노드가 다른 창에 있다")
        if (receivers.any { receiver -> up(receiver).any { it in own } }) return Cover.Clear
        val around = identities(own.flatMap { up(it).toList() })
        val over = receivers.lastOrNull { it !in around } ?: return Cover.Clear
        val covering = up(over).firstNotNullOfOrNull { layout -> path { it.layoutInfo === layout } }.orEmpty()
        val shared = identities(aimed)
        return Cover.By(covering.filter { it !in shared }.map { it.view() })
    }

    private fun up(layout: Any): Sequence<Any> = generateSequence(layout) { parent(it) }

    private fun layouts(node: ComposeNode): List<Any> = node.layoutInfo?.takeIf(placed)?.let(::listOf) ?: node.children.flatMap(::layouts)

    private fun path(matches: (ComposeNode) -> Boolean): List<ComposeNode>? = path(tree, matches)

    private fun path(nodes: List<ComposeNode>, matches: (ComposeNode) -> Boolean): List<ComposeNode>? =
        nodes.firstNotNullOfOrNull { node -> if (matches(node)) listOf(node) else path(node.children, matches)?.let { listOf(node) + it } }

    private fun ComposeNode.isAt(target: ViewNode) =
        name == target.name && fileName == target.file && lineNumber == target.line && bounds == target.sameBox

    private fun ComposeNode.view() = ViewNode(name, fileName, lineNumber, bounds[0], bounds[1], bounds[2], bounds[3])

    private fun identities(of: List<Any>): Set<Any> = Collections.newSetFromMap(IdentityHashMap<Any, Boolean>()).apply { addAll(of) }
}
