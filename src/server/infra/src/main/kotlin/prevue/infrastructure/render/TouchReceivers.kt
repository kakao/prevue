package prevue.infrastructure.render

import android.view.View
import java.lang.reflect.Method
import prevue.application.domain.model.Cover
import prevue.application.domain.model.ViewNode

internal class TouchReceivers {
    private val warnOnce = WarnOnce("터치를 받을 요소를 읽지 못했다 — 겨냥이 덮였는지 모른 채 누른다")

    fun cover(session: LayoutlibSession, tree: List<ComposeNode>, target: ViewNode, x: Int, y: Int): Cover = try {
        val root = session.viewRoot() ?: error("화면 뷰가 없다")
        var cover: Cover = Cover.Clear
        session.onSession { cover = read(root, tree, target, x, y) }
        cover
    } catch (e: Throwable) {
        warnOnce.invoke(e)
        Cover.Unknown((e.cause ?: e).toString())
    }

    private fun read(root: View, tree: List<ComposeNode>, target: ViewNode, x: Int, y: Int): Cover {
        val view = SemanticsTree.composeView(root) ?: error("Compose 뷰가 없다")
        val top = view.javaClass.getMethod("getRoot").invoke(view)
        return TouchCover(tree, top) { it.javaClass.getMethod("getParentInfo").invoke(it) }.over(target, hits(view, top, x, y))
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
        const val HIT_TEST_PARAMS = 4
        const val RESULT_AT = 1
        // 외부: PointerType.Touch — layoutlib 의 dispatchTouchEvent 가 손가락(TOOL_TYPE_FINGER)으로 넣는다
        const val FINGER = 1
    }
}
