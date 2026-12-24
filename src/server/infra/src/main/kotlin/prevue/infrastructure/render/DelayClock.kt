package prevue.infrastructure.render

import java.lang.invoke.MethodHandles
import java.lang.reflect.Method
import java.util.function.LongSupplier
import kotlinx.coroutines.SteppedTimeSource
import org.objectweb.asm.ClassReader
import org.objectweb.asm.ClassWriter
import org.objectweb.asm.commons.ClassRemapper
import org.objectweb.asm.commons.Remapper
import prevue.application.lang.MonotonicClock
import prevue.application.lang.runCatchingCancellable

internal sealed interface DelayClock {
    fun untilDue(): Long
    fun advance(nanos: Long): Boolean
    fun runDue()
    fun warnings(loader: ClassLoader, loaded: (String) -> Boolean): List<String>

    companion object {
        fun install(loader: ClassLoader, monotonic: MonotonicClock): DelayClock = runCatchingCancellable { SteppedDelayClock(loader, monotonic) }
            .getOrElse {
                System.err.println("[prevue] delay 를 세션 시계에 태우지 못했다 — render --at 이 실제 시계 대기를 알리기만 한다: $it")
                RealDelayClock
            }
    }
}

internal data object RealDelayClock : DelayClock {
    private const val WAITING = "delay() · withTimeout처럼 실제 시계로 기다리는 코루틴이 있다 — 이 세션에서는 --at이 kotlinx delay를 밀지 못해 그 뒤의 변화는 이 그림에 없거나 실행마다 다를 수 있다. " +
        "보려면 delay 대신 tween의 delayMillis 같은 애니메이션 API로 기다리거나, 프리뷰에서 그 상태를 바로 주어라"

    override fun untilDue(): Long = Long.MAX_VALUE
    override fun advance(nanos: Long): Boolean = false
    override fun runDue() = Unit

    override fun warnings(loader: ClassLoader, loaded: (String) -> Boolean): List<String> = runCatchingCancellable {
        val timers = CoroutineTimers(loader)
        listOfNotNull(WAITING.takeIf { timers.untilNext() != Long.MAX_VALUE }, timers.backgroundWarning(loaded))
    }.getOrElse {
        System.err.println("[prevue] 실제 시계 대기를 읽지 못했다 — render --at 이 delay 를 알리지 못한다: $it")
        emptyList()
    }
}

internal class SteppedDelayClock(loader: ClassLoader, monotonic: MonotonicClock) : DelayClock {
    private val timers = CoroutineTimers(loader)
    private val installed = loader.loadClass("$COROUTINES.AbstractTimeSourceKt").getDeclaredField("timeSource").apply { isAccessible = true }
    private val source: Any
    private val advance: Method
    private val runDue: Method

    init {
        val base = loader.loadClass("$COROUTINES.AbstractTimeSource")
        check(base.classLoader === loader) { "코루틴이 이 세션의 로더가 아니라 ${base.classLoader} 에서 왔다" }
        source = MethodHandles.privateLookupIn(base, MethodHandles.lookup()).defineClass(steppedFor(base.packageName))
            .getConstructor(LongSupplier::class.java).newInstance(LongSupplier(monotonic::nowNs))
        advance = source.javaClass.getMethod("advance", Long::class.java)
        runDue = source.javaClass.getMethod("runDue")
        runDue()
        installed.set(null, source)
    }

    override fun untilDue(): Long = timers.untilNext()

    override fun advance(nanos: Long): Boolean {
        advance.invoke(source, nanos)
        return untilDue() <= 0
    }

    override fun runDue() {
        runDue.invoke(source)
    }

    override fun warnings(loader: ClassLoader, loaded: (String) -> Boolean): List<String> = listOfNotNull(timers.backgroundWarning(loaded))

    fun release() {
        installed.set(null, null)
        source.javaClass.getMethod("close").invoke(source)
    }

    private companion object {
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
    }
}

private class CoroutineTimers(loader: ClassLoader) {
    private val type = loader.loadClass("$COROUTINES.DefaultExecutor")
    private val executor = type.getField("INSTANCE").get(null)
    private val next = type.superclass.getDeclaredMethod("getNextTime").apply { isAccessible = true }

    fun untilNext(): Long = next.invoke(executor) as Long

    fun backgroundWarning(loaded: (String) -> Boolean): String? =
        BACKGROUND.takeIf { loaded("${type.packageName}.scheduling.CoroutineScheduler\$Worker") }

    private companion object {
        const val BACKGROUND = "Dispatchers.IO · Default 같은 백그라운드에서 도는 코루틴이 있다 — --at은 백그라운드 일이 끝나기를 기다리지 않아 그 결과는 이 그림에 없거나 실행마다 다를 수 있다. " +
            "보려면 프리뷰에서 그 상태를 바로 주어라"
    }
}

private const val COROUTINES = "kotlinx.coroutines"
