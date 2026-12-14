package prevue.application.port

fun interface MonotonicClock {
    fun nowNs(): Long

    fun nowMs(): Long = nowNs() / 1_000_000

    fun elapsedMs(sinceNs: Long): Long = (nowNs() - sinceNs) / 1_000_000
}
