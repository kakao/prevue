package prevue.infrastructure.render

import android.view.IWindowSession
import android.view.WindowManagerGlobal
import java.lang.reflect.InvocationTargetException
import java.lang.reflect.Proxy
import prevue.common.runCatchingCancellable

internal object TouchModeWindow {
    private const val ADD_FLAG_IN_TOUCH_MODE = 1
    private val session by lazy { WindowManagerGlobal::class.java.getDeclaredField("sWindowSession").apply { isAccessible = true } }

    suspend fun <T> attach(block: suspend () -> T): Pair<T, String?> {
        val original = try {
            WindowManagerGlobal.getWindowSession()
        } catch (e: Throwable) {
            return block() to "창 세션을 얻지 못했다: $e"
        }
        val proxy = Proxy.newProxyInstance(IWindowSession::class.java.classLoader, arrayOf(IWindowSession::class.java)) { _, m, args ->
            val r = try { m.invoke(original, *(args ?: emptyArray())) } catch (e: InvocationTargetException) { throw e.targetException }
            if (m.name.startsWith("addToDisplay") && r is Int) r or ADD_FLAG_IN_TOUCH_MODE else r
        }
        try {
            session.set(null, proxy)
        } catch (e: Throwable) {
            return block() to "창 세션을 바꿔 끼우지 못했다: $e"
        }
        return try {
            block() to null
        } finally {
            runCatchingCancellable { session.set(null, original) }.onFailure { System.err.println("[prevue] 창 세션을 되돌리지 못했다 — 정적 렌더도 터치 모드로 붙는다: $it") }
        }
    }
}
