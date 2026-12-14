package prevue.application.lang

import java.time.Instant

fun interface Clock {
    fun nowMs(): Long

    fun nowInstant(): Instant = Instant.ofEpochMilli(nowMs())
}
