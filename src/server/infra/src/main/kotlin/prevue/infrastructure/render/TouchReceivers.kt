package prevue.infrastructure.render

import android.view.View
import java.lang.reflect.Method
import prevue.domain.model.Cover
import prevue.domain.model.ViewNode

internal class Receiver(val root: View, val left: Int, val top: Int) {
    companion object {
        fun at(rendered: Any, x: Int, y: Int): Receiver? {
            val session = RendererSurfaces.field(rendered.javaClass, "mSession").get(rendered)
            val resolve = session.javaClass.getDeclaredMethod("resolveTouchTarget", java.lang.Float.TYPE, java.lang.Float.TYPE)
            val target = resolve.apply { isAccessible = true }.invoke(session, x.toFloat(), y.toFloat()) ?: return null
            fun read(name: String) = target.javaClass.getMethod(name).apply { isAccessible = true }.invoke(target)
            return Receiver(read("root") as View, read("offsetX") as Int, read("offsetY") as Int)
        }
    }
}

internal class TouchReceivers {
    fun cover(session: LayoutlibSession, tree: List<ComposeNode>, target: ViewNode, x: Int, y: Int): Cover {
        val cover = judged(session, x, y) { on -> read(on, tree, target, x, y) }
        if (cover is Cover.Unknown) System.err.println("[prevue] 겨냥이 덮였는지 모른 채 누른다: ${cover.why}")
        return cover
    }

    private fun judged(session: LayoutlibSession, x: Int, y: Int, read: (Receiver) -> Cover): Cover {
        var cover: Cover = Cover.Unknown("렌더 세션에 들어가지 못했다")
        try {
            val rendered = session.renderSession() ?: return Cover.Unknown("렌더 세션이 없다")
            session.onSession { cover = Receiver.at(rendered, x, y)?.let(read) ?: Cover.Unknown("그 자리의 터치를 받는 창이 없다") }
        } catch (e: Throwable) {
            return Cover.Unknown((e.cause ?: e).toString())
        }
        return cover
    }

    private fun read(on: Receiver, tree: List<ComposeNode>, target: ViewNode, x: Int, y: Int): Cover {
        val view = SemanticsTree.composeView(on.root) ?: error("그 자리의 터치를 받는 창에 Compose 뷰가 없다")
        val top = ComposeWindows.rootOf(view)
        return TouchCover(tree, top, ViewInfoJson::isPlaced, ComposeWindows::parentOf).over(target, hits(view, top, x - on.left, y - on.top), x, y)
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
