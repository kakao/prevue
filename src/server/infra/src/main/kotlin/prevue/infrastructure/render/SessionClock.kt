package prevue.infrastructure.render

import prevue.application.port.MonotonicClock

// 외부: layoutlib 17 세션 시계는 직전 setNanosTime 과의 델타를 누적한다 — 같은 값을 두 번 넘기면 시계가 멈춘다
internal class SessionClock(private val monotonic: MonotonicClock) {
    private var lastReal = monotonic.nowNs()
    private var last = START
    private var stepped = false
    private var lent = 0L

    fun next(): Long {
        val now = monotonic.nowNs()
        val dt = if (stepped) MIN_STEP else (now - lastReal).coerceIn(MIN_STEP, MAX_SLEEP_JUMP)
        lastReal = now
        val repaid = minOf(lent, dt - MIN_STEP)
        lent -= repaid
        last += dt - repaid
        return last
    }

    fun lend(nanos: Long): Long {
        lent += nanos
        last += nanos
        return last
    }

    fun step(nanos: Long): Long {
        stepped = true
        return advance(nanos)
    }

    fun advance(nanos: Long): Long {
        lastReal = monotonic.nowNs()
        last += maxOf(nanos, MIN_STEP)
        return last
    }

    private companion object {
        const val START = 1_000_000_000L
        const val MIN_STEP = 1_000L
        const val MAX_SLEEP_JUMP = 100_000_000L
    }
}
