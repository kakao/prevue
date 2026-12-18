package prevue.infrastructure.render

import android.view.Choreographer
import com.android.layoutlib.bridge.util.ChoreographerCallbacks
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class RendererSurfacesTest {
    @Suppress("unused")
    private class Shaped(private val kept: Int = 0)

    @Suppress("unused")
    private class RenamedTask(private val myRenderSession: Any? = null, private val myLayoutlibCallback: Any? = null)

    @Test fun `열리지 않는 표면을 모두 이름으로 돌려준다`() {
        val surfaces = listOf(
            Surface("Shaped.kept") { RendererSurfaces.field(Shaped::class.java, "kept") },
            Surface("Shaped.renamed") { RendererSurfaces.field(Shaped::class.java, "renamed") },
            Surface("Shaped.gone") { RendererSurfaces.field(Shaped::class.java, "gone") },
        )
        assertEquals(listOf("Shaped.renamed", "Shaped.gone"), RendererSurfaces.unopened(surfaces))
    }

    @Test fun `뿌리 표면이 열리지 않으면 그것에 기대는 표면은 따로 세지 않는다`() {
        val root = Surface("Shaped.renamedRoot") { RendererSurfaces.field(Shaped::class.java, "renamedRoot") }
        val leaf = Surface("Shaped.leaf", root) { RendererSurfaces.field(root.value.type, "leaf") }
        assertEquals(listOf("Shaped.renamedRoot"), RendererSurfaces.unopened(listOf(root, leaf)))
    }

    @Test fun `진짜 렌더러 · layoutlib 클래스에서는 세션 표면이 모두 열린다`() {
        assertEquals(emptyList<String>(), RendererSurfaces.unopened(SessionSurfaces().all()))
    }

    @Test fun `세션 정리의 표면이 바뀌면 이름으로 잡힌다`() {
        assertEquals(
            listOf("RenderTask.myModuleClassLoaderReference"),
            RendererSurfaces.unopened(SessionSurfaces(task = RenamedTask::class.java).all()),
        )
    }

    @Suppress("unused")
    private class SingleQueueCallbacks(private val mCallbacks: List<Any> = emptyList())

    @Test fun `콜백 큐의 이름이 바뀌면 부팅 검사가 이름으로 잡는다`() {
        assertEquals(
            listOf("ChoreographerCallbacks.mCallbacksByType"),
            RendererSurfaces.unopened(SessionSurfaces(callbacks = SingleQueueCallbacks::class.java).all()),
        )
    }

    @Test fun `남은 콜백은 종류별 큐를 모두 더해 센다`() {
        val callbacks = ChoreographerCallbacks()
        val surfaces = SessionSurfaces()
        assertEquals(0, surfaces.queuedCallbacks(callbacks))
        callbacks.add(Choreographer.CALLBACK_ANIMATION, Runnable {}, null, 0)
        callbacks.add(Choreographer.CALLBACK_TRAVERSAL, Runnable {}, null, 0)
        callbacks.add(Choreographer.CALLBACK_TRAVERSAL, Runnable {}, null, 0)
        assertEquals(3, surfaces.queuedCallbacks(callbacks))
    }
}
