package prevue

import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.atomic.AtomicInteger as Counter
import kotlin.concurrent.thread
import kotlinx.coroutines.DelicateCoroutinesApi
import kotlinx.coroutines.newSingleThreadContext

@OptIn(DelicateCoroutinesApi::class)
class ThreadDeviceSeed {
    @Volatile var flag: Int = 0 // 잡는다 ThreadDevice

    @Synchronized fun syncMethod() {} // 잡는다 ThreadDevice

    @get:Synchronized val syncProp: Int = 0 // 잡는다 ThreadDevice

    fun devices(pool: ScheduledExecutorService): List<Any> { // 잡는다 ThreadDevice
        val map = ConcurrentHashMap<String, Int>() // 잡는다 ThreadDevice
        val count = Counter(0) // 잡는다 ThreadDevice
        val exec = Executors.newSingleThreadExecutor() // 잡는다 ThreadDevice
        val latch = CountDownLatch(1) // 잡는다 ThreadDevice
        val detached = thread(isDaemon = true) {} // 잡는다 ThreadDevice
        val singleThreadContext = newSingleThreadContext("x") // 잡는다 ThreadDevice
        val tl = ThreadLocal<Int>() // 잡는다 ThreadDevice
        val cv = object : ClassValue<Int>() { // 잡는다 ThreadDevice
            override fun computeValue(type: Class<*>): Int = 0
        }
        val worker = Thread {} // 잡는다 ThreadDevice
        val ok = HashMap<String, Int>()
        return listOf(pool, map, count, exec, latch, detached, singleThreadContext, tl, cv, worker, ok)
    }
}
