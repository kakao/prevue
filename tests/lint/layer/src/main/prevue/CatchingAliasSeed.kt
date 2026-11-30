package prevue

import kotlin.runCatching as attempt

fun catchingAliasSeed(work: () -> Int): Result<Int> = attempt { work() } // 잡는다 ForbiddenMethodCall/catching
