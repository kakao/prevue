package prevue.infrastructure.render

import android.view.View
import android.view.ViewGroup
import com.android.tools.rendering.classloading.ModuleClassLoader
import java.lang.reflect.InvocationTargetException
import java.lang.reflect.Method
import prevue.application.lang.runCatchingCancellable

internal object ComposeRestart {
    fun withPlacedInsets(root: View): String? {
        val views = try {
            topComposeViews(root).map { it to Lifecycle(it.javaClass.getMethod("disposeComposition"), it.javaClass.getMethod("createComposition")) }
        } catch (e: Exception) {
            return failed(e)
        }
        return runCatchingCancellable {
            views.forEach { (v, m) -> m.dispose.invoke(v) }
            views.forEach { (v, m) -> m.create.invoke(v) }
            null
        }.getOrElse(::failed)
    }

    fun prepare(loader: ModuleClassLoader) {
        val name = "androidx.compose.ui.platform.GlobalSnapshotManager"
        if (!loader.hasLoadedClass(name)) return
        val manager = loader.loadClass(name)
        val started = manager.getDeclaredField("started").apply { isAccessible = true }.get(null)
        if (!flagOf(started)) return
        val dispatcherClass = loader.loadClass("androidx.compose.ui.platform.AndroidUiDispatcher")
        val companion = dispatcherClass.getField("Companion").get(null)
        val context = companion.javaClass.getMethod("getMain").invoke(companion)
        val dispatcher = context.javaClass.getDeclaredField("element").apply { isAccessible = true }.get(context)
        for (flag in listOf("scheduledTrampolineDispatch", "scheduledFrameDispatch")) {
            dispatcherClass.getDeclaredField(flag).apply { isAccessible = true }.setBoolean(dispatcher, false)
        }
        lower(started)
        lower(manager.getDeclaredField("sent").apply { isAccessible = true }.get(null))
    }

    private fun flagOf(flag: Any) = flag.javaClass.getMethod("get").invoke(flag) as Boolean

    private fun lower(flag: Any) {
        flag.javaClass.getMethod("set", Boolean::class.javaPrimitiveType).invoke(flag, false)
    }

    fun warning(why: String) = "$FAILED: $why"

    private fun failed(e: Throwable): String = ((e as? InvocationTargetException)?.cause ?: e).toString()

    private class Lifecycle(val dispose: Method, val create: Method)

    private fun topComposeViews(v: View): List<View> = when {
        isComposeView(v.javaClass) -> listOf(v)
        v is ViewGroup -> (0 until v.childCount).flatMap { topComposeViews(v.getChildAt(it)) }
        else -> emptyList()
    }

    private tailrec fun isComposeView(c: Class<*>?): Boolean = when {
        c == null -> false
        c.name == COMPOSE_VIEW -> true
        else -> isComposeView(c.superclass)
    }

    private const val COMPOSE_VIEW = "androidx.compose.ui.platform.AbstractComposeView"
    private const val FAILED = "인셋을 넣은 뒤 컴포지션을 다시 만들지 못했다 — 컴포지션에서 읽은 WindowInsets 가 인셋 전 값일 수 있고, 옆 인셋 자세에서는 칸이 인셋 전 자리에서 움직이는 중인 그림일 수 있다"
}
