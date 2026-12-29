package prevue.infrastructure.render

import java.util.Collections
import java.util.IdentityHashMap
import prevue.application.domain.model.Cover
import prevue.application.domain.model.ViewNode

internal class TouchCover(
    private val tree: List<ComposeNode>, private val top: Any, private val placed: (Any) -> Boolean, private val parent: (Any) -> Any?,
) {
    fun over(target: ViewNode, receivers: List<Any>, x: Int, y: Int): Cover {
        val aimed = path { it.isAt(target) && layouts(it).isNotEmpty() } ?: return Cover.Unknown("겨냥한 노드가 지금 트리에 없다")
        val own = identities(layouts(aimed.last()))
        if (own.none(::isOnTop)) return overWindow(aimed, receivers, x, y)
        if (receivers.any { receiver -> up(receiver).any { it in own } }) return Cover.Clear
        val around = identities(own.flatMap { up(it).toList() })
        val over = receivers.lastOrNull { it !in around } ?: return Cover.Clear
        val shared = identities(aimed)
        return Cover.By(pathTo(over).orEmpty().filter { it !in shared }.map { it.view() })
    }

    private fun overWindow(aimed: List<ComposeNode>, receivers: List<Any>, x: Int, y: Int): Cover {
        val entry = path { it.isOnTop() } ?: return Cover.By(emptyList())
        val window = entry.last().window
        if (window == aimed.last().window) return Cover.Unknown("겨냥한 노드가 그 창의 다른 Compose 뷰에 있다")
        val path = receivers.lastOrNull()?.let(::pathTo) ?: innermost(tree) { it.has(x, y) && it.isOnTop() } ?: opener(entry)
        val shared = identities(aimed)
        return Cover.By(path.filter { it !in shared && (it.window == window || !it.hasArea) }.map { it.view() })
    }

    private fun opener(path: List<ComposeNode>): List<ComposeNode> {
        val content = path.last()
        return path.takeWhile { it.window != content.window || !it.hasArea } + content.unnamed()
    }

    private fun pathTo(over: Any): List<ComposeNode>? = up(over).firstNotNullOfOrNull { layout -> path { it.layoutInfo === layout } }

    private fun ComposeNode.isOnTop() = layoutInfo != null && placed(layoutInfo) && isOnTop(layoutInfo)

    private fun isOnTop(layout: Any) = up(layout).last() === top

    private fun up(layout: Any): Sequence<Any> = generateSequence(layout) { parent(it) }

    private fun layouts(node: ComposeNode): List<Any> = layouts(node, node.window)

    private fun layouts(node: ComposeNode, window: Int): List<Any> =
        node.layoutInfo?.takeIf { node.window == window && placed(it) }?.let(::listOf) ?: node.children.flatMap { layouts(it, window) }

    private fun path(matches: (ComposeNode) -> Boolean): List<ComposeNode>? = path(tree, matches)

    private fun path(nodes: List<ComposeNode>, matches: (ComposeNode) -> Boolean): List<ComposeNode>? =
        nodes.firstNotNullOfOrNull { node -> if (matches(node)) listOf(node) else path(node.children, matches)?.let { listOf(node) + it } }

    private fun innermost(nodes: List<ComposeNode>, matches: (ComposeNode) -> Boolean): List<ComposeNode>? =
        nodes.asReversed().firstNotNullOfOrNull { node ->
            innermost(node.children, matches)?.let { listOf(node) + it } ?: listOf(node).takeIf { matches(node) }
        }

    private fun ComposeNode.isAt(target: ViewNode) =
        name == target.name && fileName == target.file && lineNumber == target.line && bounds == target.sameBox

    private fun ComposeNode.has(x: Int, y: Int) = x in bounds[0] until bounds[2] && y in bounds[1] until bounds[3]

    private fun ComposeNode.view() = ViewNode(name, fileName, lineNumber, bounds[0], bounds[1], bounds[2], bounds[3])

    private fun identities(of: List<Any>): Set<Any> = Collections.newSetFromMap(IdentityHashMap<Any, Boolean>()).apply { addAll(of) }
}
