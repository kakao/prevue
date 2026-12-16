package prevue.infrastructure.render

import android.view.Choreographer
import com.android.layoutlib.bridge.util.ChoreographerCallbacks
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class FrameCallbackOrderTest {
    private val callbacks = ChoreographerCallbacks()
    private val ran = mutableListOf<String>()

    private fun post(type: Int, name: String, then: () -> Unit = {}) =
        callbacks.add(type, Runnable { ran += name; then() }, null, 0)

    private fun frame(): List<String> {
        ran.clear()
        for (type in listOf(Choreographer.CALLBACK_ANIMATION, Choreographer.CALLBACK_TRAVERSAL)) callbacks.execute(type, 0, null)
        return ran.toList()
    }

    @Test fun `배치를 먼저 걸어도 애니메이션이 먼저 돌고 각각 한 번만 돈다`() {
        post(Choreographer.CALLBACK_TRAVERSAL, "배치")
        post(Choreographer.CALLBACK_ANIMATION, "애니메이션")
        assertEquals(listOf("애니메이션", "배치"), frame())
        assertEquals(emptyList<String>(), frame())
    }

    @Test fun `애니메이션이 다시 건 애니메이션은 다음 프레임에 돌고 배치는 같은 프레임에 돈다`() {
        post(Choreographer.CALLBACK_ANIMATION, "애니메이션") {
            post(Choreographer.CALLBACK_ANIMATION, "다음 애니메이션")
            post(Choreographer.CALLBACK_TRAVERSAL, "배치")
        }
        assertEquals(listOf("애니메이션", "배치"), frame())
        assertEquals(listOf("다음 애니메이션"), frame())
        assertEquals(0, SessionSurfaces().queuedCallbacks(callbacks))
    }
}
