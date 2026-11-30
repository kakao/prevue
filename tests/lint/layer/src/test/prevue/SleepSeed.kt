package prevue

import java.lang.Thread.sleep

fun sleepSeed(): List<Any> {
    Thread.sleep(1) // 잡는다 ForbiddenMethodCall/test-sleep
    sleep(2) // 잡는다 ForbiddenMethodCall/test-sleep
    val reference: (Long) -> Unit = Thread::sleep // 잡는다 ForbiddenMethodCall/test-sleep
    return listOf(reference, System.nanoTime())
}
