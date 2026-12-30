package prevue.infrastructure.render

import android.view.View
import android.view.ViewGroup
import android.view.ViewRootImpl_Accessor
import android.view.WindowManager
import android.view.WindowManagerGlobal
import com.android.layoutlib.bridge.android.BridgeContext
import java.util.IdentityHashMap

internal class ComposeWindow(val id: Int, val left: Int, val top: Int) {
    companion object {
        val CONTENT = ComposeWindow(0, 0, 0)
    }
}

internal class FloatingWindow(val place: ComposeWindow, val view: ViewGroup, val compose: View) {
    val box: List<Int> get() = listOf(place.left, place.top, place.left + view.width, place.top + view.height)
    val takesKeys: Boolean get() = (view.layoutParams as WindowManager.LayoutParams).flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE == 0
}

internal object ComposeWindows {
    fun place(read: TreeRead, content: View?): TreeRead {
        if (read !is TreeRead.Built || content == null) return read
        val roots = roots(floating(content))
        return if (roots.isEmpty()) read else TreeRead.Built(WindowedTree(roots, ::parentOf).place(read.tree))
    }

    fun floating(content: View): List<FloatingWindow> = buildList {
        val session = BridgeContext.getBaseContext(content.context)
        for (view in WindowManagerGlobal.getInstance().windowViews) {
            if (view === content || view !is ViewGroup || BridgeContext.getBaseContext(view.context) !== session) continue
            val compose = SemanticsTree.composeView(view) ?: continue
            val frame = view.viewRootImpl?.let(ViewRootImpl_Accessor::getWindowFrame) ?: continue
            add(FloatingWindow(ComposeWindow(size + 1, frame.left, frame.top), view, compose))
        }
    }

    fun takingKeys(content: ViewGroup): ViewGroup = floating(content).lastOrNull { it.takesKeys }?.view ?: content

    private fun roots(floating: List<FloatingWindow>): Map<Any, ComposeWindow> =
        floating.associateTo(IdentityHashMap()) { rootOf(it.compose) to it.place }

    fun windowOf(floating: List<FloatingWindow>): (Any) -> ComposeWindow {
        val roots = roots(floating)
        return { layout -> roots[generateSequence(layout, ::parentOf).last()] ?: ComposeWindow.CONTENT }
    }

    fun rootOf(compose: View): Any = compose.javaClass.getMethod("getRoot").invoke(compose)

    fun parentOf(layout: Any): Any? = layout.javaClass.getMethod("getParentInfo").invoke(layout)
}

internal class WindowedTree(private val others: Map<Any, ComposeWindow>, private val parent: (Any) -> Any?) {
    private val homes = IdentityHashMap<Any, ComposeWindow>()
    private val held = IdentityHashMap<ComposeNode, Set<ComposeWindow>>()

    fun place(tree: List<ComposeNode>): List<ComposeNode> = tree.map { place(it, ComposeWindow.CONTENT) }

    private fun place(node: ComposeNode, outer: ComposeWindow): ComposeNode {
        val within = windowsUnder(node)
        val window = if (within.isEmpty() || outer in within) outer else within.first()
        return node.placedIn(window, node.children.map { place(it, window) })
    }

    private fun windowsUnder(node: ComposeNode): Set<ComposeWindow> = held.getOrPut(node) {
        node.layoutInfo?.let { setOf(home(it)) } ?: node.children.flatMapTo(LinkedHashSet(), ::windowsUnder)
    }

    private fun home(layout: Any): ComposeWindow = homes.getOrPut(layout) { parent(layout)?.let(::home) ?: others[layout] ?: ComposeWindow.CONTENT }
}
