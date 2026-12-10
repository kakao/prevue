package prevue

import java.lang.System.currentTimeMillis as wall
import java.time.Instant
import java.time.LocalTime

fun clockSeed(): List<Any> {
    val nanos = System.nanoTime() // 잡는다 ForbiddenMethodCall/clock
    val millis = System.currentTimeMillis() // 잡는다 ForbiddenMethodCall/clock
    val instant = Instant.now() // 잡는다 ForbiddenMethodCall/clock
    val localTime = LocalTime.now() // 잡는다 ForbiddenMethodCall/clock
    val aliased = wall() // 잡는다 ForbiddenMethodCall/clock
    val reference: () -> Long = System::nanoTime // 잡는다 ForbiddenMethodCall/clock
    val parsed = Instant.parse("2026-11-30T00:00:00Z")
    Thread.sleep(0) // 잡는다 ThreadDevice
    return listOf(nanos, millis, instant, localTime, aliased, reference, parsed)
}
