package prevue.infrastructure.process

import prevue.application.lang.MonotonicClock
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.ContributesBinding
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.flow.MutableStateFlow
import prevue.application.lang.runCatchingCancellable
import prevue.application.port.MemoryMeter

@ContributesBinding(AppScope::class)
@SingleIn(AppScope::class)
@Inject
public class ProcessMemory internal constructor(private val monotonic: MonotonicClock) : MemoryMeter {
    private val cached = MutableStateFlow<Pair<Long, Long?>?>(null)

    override fun rssMb(): Long? {
        val now = monotonic.nowNs()
        cached.value?.let { (at, v) -> if (now - at < 1_000_000_000L) return v }
        val v = runCatchingCancellable {
            val p = ProcessBuilder("ps", "-o", "rss=", "-p", ProcessHandle.current().pid().toString()).redirectErrorStream(true).start()
            val out = p.inputStream.bufferedReader().readText().trim()
            if (!p.waitFor(2, TimeUnit.SECONDS)) { p.destroyForcibly(); null } else out.toLongOrNull()?.div(1024)
        }.getOrNull()
        cached.value = now to v
        return v
    }
}
