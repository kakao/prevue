package prevue.infrastructure.render

import java.lang.invoke.MethodHandles
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.locks.ReentrantLock
import java.util.function.LongSupplier
import kotlinx.coroutines.SteppedTimeSource
import org.objectweb.asm.ClassReader
import org.objectweb.asm.ClassWriter
import org.objectweb.asm.commons.ClassRemapper
import org.objectweb.asm.commons.Remapper
import prevue.application.lang.MonotonicClock
import prevue.application.lang.runCatchingCancellable

internal class DelayClock private constructor(loader: ClassLoader, monotonic: MonotonicClock) {
    private val now = AtomicLong(monotonic.nowNs())
    private val turn = ReentrantLock()
    private val timers = Timers(loader)
    private val installed = loader.loadClass("$COROUTINES.AbstractTimeSourceKt").getDeclaredField("timeSource").apply { isAccessible = true }
    private val source: Any

    init {
        val base = loader.loadClass("$COROUTINES.AbstractTimeSource")
        check(base.classLoader === loader) { "코루틴이 이 세션의 로더가 아니라 ${base.classLoader} 에서 왔다" }
        source = MethodHandles.privateLookupIn(base, MethodHandles.lookup()).defineClass(steppedFor(base.packageName))
            .getConstructor(AtomicLong::class.java, LongSupplier::class.java, Runnable::class.java)
            .newInstance(now, LongSupplier(monotonic::nowNs), Runnable(::runDue))
        installed.set(null, source)
    }

    fun untilDue(): Long = timers.untilNext()

    fun advance(nanos: Long): Boolean {
        now.addAndGet(nanos)
        return untilDue() <= 0
    }

    fun runDue() {
        if (!turn.tryLock()) return
        try {
            while (timers.runNext() <= 0) Unit
        } finally {
            turn.unlock()
        }
    }

    fun release() {
        installed.set(null, null)
        source.javaClass.getMethod("close").invoke(source)
    }

    private class Timers(loader: ClassLoader) {
        private val type = loader.loadClass("$COROUTINES.DefaultExecutor")
        private val executor = type.getField("INSTANCE").get(null)
        private val next = type.superclass.getDeclaredMethod("getNextTime").apply { isAccessible = true }
        private val process = type.getMethod("processNextEvent")
        val packageName: String = type.packageName

        fun untilNext(): Long = next.invoke(executor) as Long
        fun runNext(): Long = process.invoke(executor) as Long
    }

    companion object {
        private const val COROUTINES = "kotlinx.coroutines"
        private const val WORKER = "scheduling.CoroutineScheduler\$Worker"
        private const val BACKGROUND = "Dispatchers.IO · Default 같은 백그라운드에서 도는 코루틴이 있다 — --at은 백그라운드 일이 끝나기를 기다리지 않아 그 결과는 이 그림에 없거나 실행마다 다를 수 있다. " +
            "보려면 프리뷰에서 그 상태를 바로 주어라"
        private const val REAL_CLOCK = "delay() · withTimeout처럼 실제 시계로 기다리는 코루틴이 있다 — 이 세션에서는 --at이 kotlinx delay를 밀지 못해 그 뒤의 변화는 이 그림에 없거나 실행마다 다를 수 있다. " +
            "보려면 delay 대신 tween의 delayMillis 같은 애니메이션 API로 기다리거나, 프리뷰에서 그 상태를 바로 주어라"

        // 외부: 렌더러는 프리뷰의 코루틴을 _layoutlib_._internal_ 아래로 이름을 바꿔 올린다
        private fun steppedFor(packageName: String): ByteArray {
            val type = SteppedTimeSource::class.java
            val bytes = type.getResourceAsStream("${type.simpleName}.class")!!.use { it.readBytes() }
            val from = type.packageName.replace('.', '/')
            val to = packageName.replace('.', '/')
            val writer = ClassWriter(0)
            ClassReader(bytes).accept(ClassRemapper(writer, object : Remapper() {
                override fun map(name: String) = if (name.startsWith("$from/")) to + name.removePrefix(from) else name
            }), 0)
            return writer.toByteArray()
        }

        fun install(loader: ClassLoader, monotonic: MonotonicClock): DelayClock? = runCatchingCancellable { DelayClock(loader, monotonic) }
            .onFailure { System.err.println("[prevue] delay 를 세션 시계에 태우지 못했다 — render --at 이 실제 시계 대기를 알리기만 한다: $it") }.getOrNull()

        fun warning(clock: DelayClock?, loader: ClassLoader, loaded: (String) -> Boolean): String? = runCatchingCancellable {
            val timers = clock?.timers ?: Timers(loader)
            when {
                loaded("${timers.packageName}.$WORKER") -> BACKGROUND
                clock == null && timers.untilNext() != Long.MAX_VALUE -> REAL_CLOCK
                else -> null
            }
        }.onFailure { System.err.println("[prevue] 실제 시계 대기를 읽지 못했다 — render --at 이 delay 를 알리지 못한다: $it") }.getOrNull()
    }
}
