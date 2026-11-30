package prevue.infrastructure.bindings

import java.time.Instant
import prevue.application.port.Clock
import prevue.application.port.MonotonicClock

public object SystemClocks {
    public val wall: Clock = object : Clock {
        override fun nowMs(): Long = System.currentTimeMillis()
        override fun nowInstant(): Instant = Instant.now()
    }

    public val monotonic: MonotonicClock = MonotonicClock(System::nanoTime)
}
