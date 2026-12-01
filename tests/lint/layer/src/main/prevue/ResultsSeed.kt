package prevue

import prevue.application.lang.runCatchingCancellable as catching
import java.io.File

fun moveFile(file: File, target: File) {
    file.renameTo(target) // 잡는다 IgnoredRename
    val renamed = file.renameTo(target)
    if (!renamed && !file.renameTo(target)) error("rename failed")
}

fun retryMove(file: File, target: File) = file.renameTo(target)

fun discardFailure(action: () -> Unit, ready: Boolean) {
    catching { action() } // 잡는다 DiscardedCatchingResult
    catching { action() }.getOrNull() // 잡는다 DiscardedCatchingResult
    runCatching { action() } // 잡는다 ForbiddenMethodCall/catching DiscardedCatchingResult
    repeat(2) { catching { action() } } // 잡는다 DiscardedCatchingResult
    if (ready) catching { action() } // 잡는다 DiscardedCatchingResult
    catching { action() }.onFailure { println(it) }
    catching { action() }.getOrThrow()
    catching { action() }.isFailure
    val result = catching { action() }
    println(result)
}

fun returnedFailure(action: () -> Unit) = catching { action() }.getOrNull()

fun consumedFailure(actions: List<() -> Unit>) = actions.map { catching { it() } }
