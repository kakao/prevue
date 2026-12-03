package prevue

import kotlinx.coroutines.delay as pause

object LocalClock {
    suspend fun delay(ms: Long) = ms.let {}
}

suspend fun delaySeed(): Long {
    kotlinx.coroutines.delay(50) // 잡는다 ForbiddenMethodCall/test-delay
    pause(10) // 잡는다 ForbiddenMethodCall/test-delay
    LocalClock.delay(5)
    return 0L
}
