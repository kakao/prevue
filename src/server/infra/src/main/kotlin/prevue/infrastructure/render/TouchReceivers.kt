package prevue.infrastructure.render

import android.view.View
import java.lang.reflect.Method
import prevue.application.domain.model.Cover
import prevue.application.domain.model.ViewNode

internal class TouchReceivers {
    fun cover(session: LayoutlibSession, tree: List<ComposeNode>, target: ViewNode, x: Int, y: Int): Cover {
        val cover = judged(session, x, y) { root -> read(root, tree, target, x, y) }
        if (cover is Cover.Unknown) System.err.println("[prevue] 겨냥이 덮였는지 모른 채 누른다: ${cover.why}")
        return cover
    }

    private fun judged(session: LayoutlibSession, x: Int, y: Int, read: (View) -> Cover): Cover {
        var cover: Cover = Cover.Unknown("렌더 세션에 들어가지 못했다")
        try {
            val root = session.viewRoot() ?: return Cover.Unknown("화면 뷰가 없다")
            val rendered = session.renderSession() ?: return Cover.Unknown("렌더 세션이 없다")
            session.onSession { cover = if (windowAt(rendered, x, y)?.rootView === root) read(root) else Cover.Unknown(OTHER_WINDOW) }
        } catch (e: Throwable) {
            return Cover.Unknown((e.cause ?: e).toString())
        }
        return cover
    }

    private fun windowAt(rendered: Any, x: Int, y: Int): View? {
        val session = RendererSurfaces.field(rendered.javaClass, "mSession").get(rendered)
        val resolve = session.javaClass.getDeclaredMethod("resolveTouchTarget", java.lang.Float.TYPE, java.lang.Float.TYPE)
        val window = resolve.apply { isAccessible = true }.invoke(session, x.toFloat(), y.toFloat()) ?: return null
        return window.javaClass.getMethod("root").apply { isAccessible = true }.invoke(window) as? View
    }

    private fun read(root: View, tree: List<ComposeNode>, target: ViewNode, x: Int, y: Int): Cover {
        val view = SemanticsTree.composeView(root) ?: error("Compose 뷰가 없다")
        val top = view.javaClass.getMethod("getRoot").invoke(view)
        return TouchCover(tree, top, ViewInfoJson::isPlaced) { it.javaClass.getMethod("getParentInfo").invoke(it) }.over(target, hits(view, top, x, y))
    }

    private fun hits(view: View, top: Any, x: Int, y: Int): List<Any> {
        val test = top.javaClass.methods.single(::isHitTest)
        val result = test.parameterTypes[RESULT_AT].getConstructor().newInstance()
        val at = IntArray(2).also(view::getLocationInWindow)
        test.invoke(top, offset(x - at[0], y - at[1]), result, FINGER, true)
        val layoutOf = Class.forName("androidx.compose.ui.node.DelegatableNodeKt", false, top.javaClass.classLoader)
            .methods.single { it.name == "requireLayoutNode" && it.parameterCount == 1 }
        return (result as List<*>).filterNotNull().map { layoutOf.invoke(null, it) }
    }

    private fun isHitTest(method: Method) = method.name.startsWith("hitTest-") && method.parameterCount == HIT_TEST_PARAMS

    // 외부: Offset 은 x(위 32비트)·y(아래 32비트)의 float 비트를 묶은 long 이다
    private fun offset(x: Int, y: Int): Long =
        (x.toFloat().toRawBits().toLong() shl 32) or (y.toFloat().toRawBits().toLong() and 0xFFFFFFFFL)

    private companion object {
        const val OTHER_WINDOW = "그 자리의 터치를 다른 창(팝업 · 다이얼로그)이 받는다"
        const val HIT_TEST_PARAMS = 4
        const val RESULT_AT = 1
        // 외부: PointerType.Touch — layoutlib 의 dispatchTouchEvent 가 손가락(TOOL_TYPE_FINGER)으로 넣는다
        const val FINGER = 1
    }
}
