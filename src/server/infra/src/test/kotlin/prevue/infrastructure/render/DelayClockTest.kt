package prevue.infrastructure.render

import java.lang.reflect.InvocationTargetException
import java.lang.reflect.Proxy
import java.net.URLClassLoader
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class DelayClockTest {
    private val loader = SessionLoader()
    private var clock: SteppedDelayClock? = null

    @AfterEach
    fun release() {
        clock?.release()
        loader.close()
    }

    @Test
    fun `delay 는 민 만큼만 흘러 때가 된 걸음에서 깨어난다`() {
        val clock = install()
        val woken = AtomicInteger()
        loader.delay(500, woken::incrementAndGet)
        clock.step(499)
        assertEquals(0, woken.get())
        assertEquals(1_000_000L, clock.untilDue())
        clock.step(1)
        assertEquals(1, woken.get())
    }

    @Test
    fun `민 시계가 멈춰 있으면 실제 시간이 지나도 delay 가 깨어나지 않는다`() {
        install()
        val woken = CountDownLatch(1)
        loader.delay(1, woken::countDown)
        assertTrue(!woken.await(200, TimeUnit.MILLISECONDS))
    }

    @Test
    fun `때마다 끊어 밀면 이어지는 delay 의 오차가 쌓이지 않는다`() {
        val clock = install()
        val ticks = AtomicInteger()
        fun tick() { loader.delay(1000) { ticks.incrementAndGet(); tick() } }
        tick()
        clock.stepBy(16, 10_050)
        assertEquals(10, ticks.get())
    }

    @Test
    fun `runBlocking 안의 delay 는 시계가 멈춰 있어도 실제 시간으로 끝난다`() {
        install()
        val done = CountDownLatch(1)
        val blocked = thread(isDaemon = true) { loader.run(BlockingWork::class.java); done.countDown() }
        assertTrue(done.await(10, TimeUnit.SECONDS), "runBlocking 이 끝나지 않았다 — ${blocked.stackTrace.joinToString("\n")}")
    }

    @Test
    fun `runBlocking 이 쓴 실제 시간은 바깥 delay 를 앞당기지 않는다`() {
        val clock = install()
        val woken = AtomicInteger()
        loader.delay(5_000, woken::incrementAndGet)
        loader.run(BlockingWork::class.java)
        assertEquals(5_000_000_000L, clock.untilDue())
        clock.step(5_000)
        assertEquals(1, woken.get())
    }

    @Test
    fun `풀면 delay 가 실제 시계로 돌아간다`() {
        install().release()
        clock = null
        val woken = CountDownLatch(1)
        loader.delay(1, woken::countDown)
        assertTrue(woken.await(10, TimeUnit.SECONDS))
    }

    @Test
    fun `남은 delay 가 있어도 풀면 타이머 스레드가 남은 일을 이어 간다`() {
        val clock = install()
        val woken = CountDownLatch(1)
        loader.delay(30, woken::countDown)
        clock.release()
        this.clock = null
        assertTrue(woken.await(10, TimeUnit.SECONDS))
    }

    @Test
    fun `코루틴이 세션 로더의 것이 아니면 끼우지 않고 실제 시계 대기를 알린다`() {
        val clock = DelayClock.install(object : ClassLoader(loader) {}, System::nanoTime)
        assertEquals(RealDelayClock, clock)
        assertEquals(emptyList<String>(), clock.warnings(loader, loader::loaded))
        loader.delay(60_000) {}
        assertTrue("delay" in clock.warnings(loader, loader::loaded).single())
    }

    @Test
    fun `끼우지 못한 채 백그라운드도 쓰면 실제 시계 대기와 백그라운드를 둘 다 알린다`() {
        loader.run(BlockingWork::class.java)
        loader.delay(60_000) {}
        val warnings = RealDelayClock.warnings(loader, loader::loaded)
        assertEquals(2, warnings.size, "$warnings")
        assertTrue("delay" in warnings[0] && "백그라운드" in warnings[1], "$warnings")
    }

    @Test
    fun `밀 수 있으면 delay 를 알리지 않고 백그라운드 코루틴만 알린다`() {
        val clock = install()
        loader.delay(60_000) {}
        assertEquals(emptyList<String>(), clock.warnings(loader, loader::loaded))
        loader.run(BlockingWork::class.java)
        assertTrue("백그라운드" in clock.warnings(loader, loader::loaded).single())
    }

    private fun install(): SteppedDelayClock = (DelayClock.install(loader, System::nanoTime) as SteppedDelayClock).also { clock = it }

    private fun DelayClock.step(ms: Long) {
        if (advance(ms * 1_000_000)) runDue()
    }

    private fun DelayClock.stepBy(frameMs: Long, ms: Long) {
        var left = ms * 1_000_000
        while (left > 0) {
            val dt = minOf(frameMs * 1_000_000, left, untilDue())
            if (advance(dt)) runDue()
            left -= dt
        }
    }

    internal class BlockingWork : Runnable {
        override fun run() = runBlocking {
            withTimeoutOrNull(5) { awaitCancellation() }
            withContext(Dispatchers.Default) { withTimeoutOrNull(5) { awaitCancellation() } }
            Unit
        }
    }

    private class SessionLoader : URLClassLoader(
        listOf(CoroutineScope::class.java, Unit::class.java, DelayClockTest::class.java)
            .map { it.protectionDomain.codeSource.location }.distinct().toTypedArray(),
        getPlatformClassLoader(),
    ) {
        private val continuation = loadClass("kotlin.coroutines.Continuation")
        private val empty = loadClass("kotlin.coroutines.EmptyCoroutineContext").getField("INSTANCE").get(null)
        private val delay = loadClass("kotlinx.coroutines.DelayKt").getMethod("delay", Long::class.java, continuation)

        fun loaded(name: String) = findLoadedClass(name) != null

        fun delay(ms: Long, then: () -> Unit) {
            val waiting = Proxy.newProxyInstance(this, arrayOf(continuation)) { self, method, args ->
                when (method.name) {
                    "getContext" -> empty
                    "resumeWith" -> then()
                    "equals" -> self === args[0]
                    "hashCode" -> System.identityHashCode(self)
                    else -> "waiting"
                }
            }
            if (delay.invoke(null, ms, waiting).toString() != "COROUTINE_SUSPENDED") then()
        }

        fun run(work: Class<out Runnable>) {
            val body = loadClass(work.name).getDeclaredConstructor().apply { isAccessible = true }.newInstance() as Runnable
            try { body.run() } catch (e: InvocationTargetException) { throw e.targetException }
        }
    }
}
