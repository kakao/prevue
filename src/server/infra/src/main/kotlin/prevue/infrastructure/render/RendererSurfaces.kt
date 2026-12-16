package prevue.infrastructure.render

import android.os.Handler
import android.util.SparseArray
import com.android.layoutlib.bridge.util.ChoreographerCallbacks
import com.android.layoutlib.bridge.util.HandlerMessageQueue
import com.android.tools.configurations.Configuration
import com.android.tools.render.Renderer
import com.android.tools.render.StandaloneRenderModelModule
import com.android.tools.rendering.RenderService
import com.android.tools.rendering.RenderTask
import java.lang.reflect.Field
import java.util.concurrent.locks.Lock
import prevue.application.domain.model.phrase
import prevue.application.lang.runCatchingCancellable

internal class Surface<T>(val label: String, val needs: Surface<*>? = null, open: () -> T) {
    val value: T by lazy(open)
    val opens: Boolean get() = runCatchingCancellable { value }.isSuccess
}

internal class RendererMismatch(val unopened: List<String>) :
    IllegalStateException(phrase("renderer.mismatch", "surfaces" to unopened.joinToString()).text)

internal class RendererSurfaces(renderer: Renderer) {
    val renderService = Surface("Renderer.renderService") { field(Renderer::class.java, "renderService").get(renderer) as RenderService }
    val baseConfiguration = Surface("Renderer.baseConfiguration") { field(Renderer::class.java, "baseConfiguration").get(renderer) as Configuration }
    val manager = Surface("Renderer.moduleClassLoaderManager") { field(Renderer::class.java, "moduleClassLoaderManager").get(renderer) }
    val createClassLoader = Surface("ModuleClassLoaderManager.createClassLoader", manager) {
        managerClass().getDeclaredMethod("createClassLoader", ClassLoader::class.java).apply { isAccessible = true }
    }
    val sharedLoader = Surface("ModuleClassLoaderManager.currentSharedClassLoader", manager) {
        field(managerClass(), "currentSharedClassLoader")
    }
    val sharedLock = Surface("ModuleClassLoaderManager.sharedClassLoadersLock", manager) {
        field(managerClass(), "sharedClassLoadersLock").get(manager.value) as Lock
    }
    val dependencies = Surface("StandaloneRenderModelModule.dependencies") { field(StandaloneRenderModelModule::class.java, "dependencies") }

    val session = SessionSurfaces()

    private fun managerClass(): Class<*> = manager.value.javaClass

    fun all(): List<Surface<*>> = listOf(
        renderService, baseConfiguration, manager, createClassLoader, sharedLoader, sharedLock, dependencies,
    ) + session.all()

    fun opened(): RendererSurfaces = apply {
        val unopened = unopened(all())
        if (unopened.isNotEmpty()) throw RendererMismatch(unopened)
    }

    companion object {
        fun unopened(surfaces: List<Surface<*>>): List<String> =
            surfaces.filter { s -> s.needs?.opens != false && !s.opens }.map { it.label }

        fun field(owner: Class<*>, name: String): Field = owner.getDeclaredField(name).apply { isAccessible = true }
    }
}

internal class SessionSurfaces(task: Class<*> = RenderTask::class.java, callbacks: Class<*> = ChoreographerCallbacks::class.java) {
    val renderSession = Surface("RenderTask.myRenderSession") { RendererSurfaces.field(task, "myRenderSession") }
    val loaderReference = Surface("RenderTask.myModuleClassLoaderReference") { RendererSurfaces.field(task, "myModuleClassLoaderReference") }
    val layoutlibCallback = Surface("RenderTask.myLayoutlibCallback") { RendererSurfaces.field(task, "myLayoutlibCallback") }
    private val callbackQueues = Surface("ChoreographerCallbacks.mCallbacksByType") {
        RendererSurfaces.field(callbacks, "mCallbacksByType").also { check(it.type == SparseArray::class.java) }
    }
    private val messageQueues = Surface("HandlerMessageQueue.runnablesMap") {
        RendererSurfaces.field(HandlerMessageQueue::class.java, "runnablesMap").also { check(Map::class.java.isAssignableFrom(it.type)) }
    }

    fun queuedMessages(queue: HandlerMessageQueue): Int {
        val queues = messageQueues.value.get(queue) as Map<*, *>
        return synchronized(queues) {
            queues.entries.sumOf { (handler, messages) ->
                if ((handler as Handler).looper.thread.name == SYNC_TIMEOUT_THREAD) 0 else (messages as Collection<*>).size
            }
        }
    }

    fun queuedCallbacks(callbacks: ChoreographerCallbacks): Int {
        val queues = callbackQueues.value.get(callbacks) as SparseArray<*>
        return synchronized(queues) { (0 until queues.size()).sumOf { (queues.valueAt(it) as Collection<*>).size } }
    }

    fun all(): List<Surface<*>> = listOf(renderSession, loaderReference, layoutlibCallback, callbackQueues, messageQueues)

    private companion object {
        // 외부: layoutlib 17.1 은 창을 다시 배치할 때마다 SurfaceSyncGroup 의 1초 시간 초과를 세션 큐에 넣는다
        const val SYNC_TIMEOUT_THREAD = "SurfaceSyncGroupTimer"
    }
}
