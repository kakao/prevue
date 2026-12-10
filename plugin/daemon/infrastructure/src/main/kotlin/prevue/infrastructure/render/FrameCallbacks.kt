package prevue.infrastructure.render

import com.android.ide.common.rendering.api.ILayoutLog
import com.android.layoutlib.bridge.SessionInteractiveData
import com.android.layoutlib.bridge.impl.RenderAction
import com.android.layoutlib.bridge.util.ChoreographerCallbacks

// 외부: layoutlib 17 Choreographer_Delegate.doCallbacks가 ANIMATION(1)과 TRAVERSAL(3)에서 같은 큐를 두 번 실행해 렌더 전 콜백에서 Transition.onFrame이 끝난다
internal class FrameCallbacks {
    private var installed = false
    private var ranThisFrame = false

    fun beforeExecute(onSession: (() -> Unit) -> Unit) {
        if (!installed) onSession { install() }
        ranThisFrame = false
    }

    private fun install() {
        val interactive = RenderAction.getCurrentContext()?.sessionInteractiveData ?: return
        val original = interactive.choreographerCallbacks
        if (original.javaClass == ChoreographerCallbacks::class.java) {
            val guarded = object : ChoreographerCallbacks() {
                override fun execute(currentTimeNanos: Long, log: ILayoutLog?) {
                    if (ranThisFrame) return
                    ranThisFrame = true
                    super.execute(currentTimeNanos, log)
                }
            }
            @Suppress("UNCHECKED_CAST")
            val from = callbacksListField.get(original) as MutableList<Any?>
            @Suppress("UNCHECKED_CAST")
            val to = callbacksListField.get(guarded) as MutableList<Any?>
            to.addAll(from)
            from.clear()
            callbacksField.set(interactive, guarded)
        }
        installed = true
    }

    private companion object {
        val callbacksListField by lazy {
            ChoreographerCallbacks::class.java.getDeclaredField("mCallbacks").apply { isAccessible = true }
        }
        val callbacksField by lazy {
            SessionInteractiveData::class.java.getDeclaredField("mChoreographerCallbacks").apply { isAccessible = true }
        }
    }
}
