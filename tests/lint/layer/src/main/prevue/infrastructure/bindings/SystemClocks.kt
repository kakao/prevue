package prevue.infrastructure.bindings

import java.time.Instant

object SystemClocks {
    fun wallMs(): Long = System.currentTimeMillis()
    fun instant(): Instant = Instant.now()
    val monotonic: () -> Long = System::nanoTime
}
