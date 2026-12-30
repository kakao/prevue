package prevue.infrastructure.render

import com.android.ide.common.rendering.api.ViewInfo
import prevue.domain.model.ComposableOrigin
import prevue.domain.model.ViewNode
import prevue.common.runCatchingCancellable

internal object ViewInfoJson {
    fun layoutlib(vi: ViewInfo): Map<String, Any?> = mapOf(
        "className" to (vi.className ?: ""),
        "bounds" to listOf(vi.left, vi.top, vi.right, vi.bottom),
        "viewObjectType" to vi.viewObject?.javaClass?.name,
        "children" to vi.children.orEmpty().map { layoutlib(it) },
    )

    fun nodes(compose: List<Map<String, Any?>>): List<ViewNode> = buildList {
        fun walk(list: List<*>, outer: List<List<Int>>, outerWindow: Int) {
            for (item in list) {
                val fields = item as? Map<*, *> ?: continue
                val bounds = (fields["bounds"] as? List<*>)?.map { (it as Number).toInt() } ?: listOf(0, 0, 0, 0)
                val window = (fields["window"] as? Number)?.toInt() ?: 0
                val ancestors = if (window == outerWindow) outer else emptyList()
                val line = (fields["lineNumber"] as? Number)?.toInt() ?: -1
                val beyond = ancestors.filterNot { within(it, bounds) }.reduceOrNull(::intersect)
                val (name, file) = listOf("name", "fileName").map { fields[it]?.toString() ?: "" }
                add(ViewNode(name, file, line, bounds[0], bounds[1], bounds[2], bounds[3], beyond, window))
                val hasArea = bounds[2] > bounds[0] && bounds[3] > bounds[1]
                val next = if (hasArea && ancestors.lastOrNull() != bounds) ancestors + listOf(bounds) else ancestors
                walk(fields["children"] as? List<*> ?: emptyList<Any>(), next, window)
            }
        }
        walk(compose, emptyList(), 0)
    }

    private fun within(inner: List<Int>, outer: List<Int>) =
        inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3]

    private fun intersect(one: List<Int>, other: List<Int>): List<Int> = when {
        within(one, other) -> one
        within(other, one) -> other
        else -> listOf(maxOf(one[0], other[0]), maxOf(one[1], other[1]), minOf(one[2], other[2]), minOf(one[3], other[3]))
    }

    fun compose(tree: List<ComposeNode>, origins: (Int) -> ComposableOrigin? = { null }): List<Map<String, Any?>> =
        tree.flatMap { nodes(it, origins) }.map { it.json }

    fun read(roots: List<ViewInfo>, windowed: Boolean = false): TreeRead {
        val adapter = adapter(roots) ?: return TreeRead.NotCompose
        return TreeRead.Built(ToolingTree.of(adapter.javaClass).read(adapter, windowed))
    }

    fun adapter(roots: List<ViewInfo>): Any? = roots.firstNotNullOfOrNull { findAdapter(it) }

    fun toolingMismatch(roots: List<ViewInfo>): String? = adapter(roots)?.let { ToolingTree.of(it.javaClass).missing }

    private fun findAdapter(vi: ViewInfo): Any? {
        vi.viewObject?.takeIf { it.javaClass.name == ADAPTER }?.let { return it }
        return vi.children.orEmpty().firstNotNullOfOrNull { findAdapter(it) }
    }

    private const val LOCATION_DEPTH = 4
    private const val ADAPTER = "androidx.compose.ui.tooling.ComposeViewAdapter"

    private class Node(val json: Map<String, Any?>, val holdsPlacedLayout: Boolean, val hasArea: Boolean) {
        val shown: Boolean get() = holdsPlacedLayout || hasArea
    }

    private fun nodes(node: ComposeNode, origins: (Int) -> ComposableOrigin?): List<Node> {
        val layout = node.layoutInfo
        val placed = layout == null || isPlaced(layout)
        val kids = node.children.map { nodes(it, origins) }
        val children = kids.flatten()
        if (!placed) return if (children.any { it.holdsPlacedLayout }) children else emptyList()
        val holdsPlacedLayout = layout != null || children.any { it.holdsPlacedLayout }
        if (kids.any { it.isEmpty() } && layout == null && children.none { it.shown }) return emptyList()
        val box = node.bounds
        return listOf(Node(buildMap {
            put("name", node.name)
            put("fileName", node.fileName)
            put("lineNumber", node.lineNumber)
            putAll(originOf(node, origins))
            put("bounds", box)
            if (node.window != 0) put("window", node.window)
            if (layout != null) put("modifiers", ModifierChain.of(layout))
            put("children", children.map { it.json })
        }, holdsPlacedLayout, node.hasArea))
    }

    private fun originOf(node: ComposeNode, origins: (Int) -> ComposableOrigin?): Map<String, String> {
        val caller = node.packageHash
        val inner = located(node.children, LOCATION_DEPTH)
        val defined = inner.firstOrNull { it != caller } ?: inner.firstOrNull()
        return defined?.let(origins)?.let { mapOf("origin" to it.key) }.orEmpty()
    }

    private fun located(children: List<ComposeNode>, depth: Int): List<Int> = children.flatMap { child ->
        child.packageHash?.let(::listOf) ?: if (depth > 1) located(child.children, depth - 1) else emptyList()
    }

    fun isPlaced(layout: Any): Boolean =
        runCatchingCancellable { layout.javaClass.getMethod("isPlaced").invoke(layout) as? Boolean }.getOrNull() ?: true
}
