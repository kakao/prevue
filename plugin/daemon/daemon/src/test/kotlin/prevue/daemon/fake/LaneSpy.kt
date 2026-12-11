package prevue.daemon.fake

import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Delay
import kotlinx.coroutines.InternalCoroutinesApi
import kotlinx.coroutines.Runnable

internal open class LaneSpy private constructor(private val inner: CoroutineDispatcher) : CoroutineDispatcher() {
    class View(val parallelism: Int, val name: String?, val spy: LaneSpy)

    private val recorded = CopyOnWriteArrayList<View>()

    val views: List<View> get() = recorded.flatMap { listOf(it) + it.spy.views }
    private val count = AtomicInteger()
    val dispatched: Int get() = count.get()

    fun lanes(): List<Pair<Int, String?>> = views.map { it.parallelism to it.name }

    fun view(name: String): LaneSpy = views.single { it.name == name }.spy

    override fun dispatch(context: CoroutineContext, block: Runnable) {
        count.incrementAndGet()
        inner.dispatch(context, Runnable {
            val before = running.get()
            running.set(this)
            try { block.run() } finally { running.set(before) }
        })
    }

    override fun limitedParallelism(parallelism: Int, name: String?): CoroutineDispatcher =
        invoke(inner.limitedParallelism(parallelism, name)).also { recorded += View(parallelism, name, it) }

    @OptIn(InternalCoroutinesApi::class)
    private class Delaying(inner: CoroutineDispatcher, delay: Delay) : LaneSpy(inner), Delay by delay

    companion object {
        private val running = ThreadLocal<LaneSpy?>()

        @OptIn(InternalCoroutinesApi::class)
        operator fun invoke(inner: CoroutineDispatcher): LaneSpy =
            (inner as? Delay)?.let { Delaying(inner, it) } ?: LaneSpy(inner)

        fun current(): LaneSpy? = running.get()
    }
}
