package prevue.infrastructure.render

import android.view.View
import android.view.ViewRootImpl_Accessor
import android.view.WindowManagerGlobal
import com.android.layoutlib.bridge.android.BridgeContext
import java.util.IdentityHashMap

internal class ComposeWindow(val id: Int, val left: Int, val top: Int)

internal object ComposeWindows {
    fun place(read: TreeRead, content: View?): TreeRead {
        if (read !is TreeRead.Built || content == null) return read
        val others = others(content)
        return if (others.isEmpty()) read else TreeRead.Built(WindowedTree(others, ::parentOf).place(read.tree))
    }

    fun rootOf(compose: View): Any = compose.javaClass.getMethod("getRoot").invoke(compose)

    fun parentOf(layout: Any): Any? = layout.javaClass.getMethod("getParentInfo").invoke(layout)

    private fun others(content: View): Map<Any, ComposeWindow> = IdentityHashMap<Any, ComposeWindow>().apply {
        val session = BridgeContext.getBaseContext(content.context)
        for (view in WindowManagerGlobal.getInstance().windowViews) {
            if (view === content || BridgeContext.getBaseContext(view.context) !== session) continue
            val compose = SemanticsTree.composeView(view) ?: continue
            val frame = view.viewRootImpl?.let(ViewRootImpl_Accessor::getWindowFrame) ?: continue
            put(rootOf(compose), ComposeWindow(size + 1, frame.left, frame.top))
        }
    }
}

internal class WindowedTree(private val others: Map<Any, ComposeWindow>, private val parent: (Any) -> Any?) {
    private val homes = IdentityHashMap<Any, ComposeWindow>()
    private val held = IdentityHashMap<ComposeNode, Set<ComposeWindow>>()

    fun place(tree: List<ComposeNode>): List<ComposeNode> = tree.map { place(it, CONTENT) }

    private fun place(node: ComposeNode, outer: ComposeWindow): ComposeNode {
        val within = windowsUnder(node)
        val window = if (within.isEmpty() || outer in within) outer else within.first()
        return node.placedIn(window, node.children.map { place(it, window) })
    }

    private fun windowsUnder(node: ComposeNode): Set<ComposeWindow> = held.getOrPut(node) {
        node.layoutInfo?.let { setOf(home(it)) } ?: node.children.flatMapTo(LinkedHashSet(), ::windowsUnder)
    }

    private fun home(layout: Any): ComposeWindow = homes.getOrPut(layout) { parent(layout)?.let(::home) ?: others[layout] ?: CONTENT }

    private companion object {
        val CONTENT = ComposeWindow(0, 0, 0)
    }
}
