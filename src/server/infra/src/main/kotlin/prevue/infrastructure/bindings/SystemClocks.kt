package prevue.infrastructure.bindings

import java.time.Instant
import prevue.common.Clock
import prevue.common.MonotonicClock

public object SystemClocks {
    public val wall: Clock = object : Clock {
        override fun nowMs(): Long = System.currentTimeMillis()
        override fun nowInstant(): Instant = Instant.now()
    }

    public val monotonic: MonotonicClock = MonotonicClock(System::nanoTime)
}
