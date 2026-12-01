package prevue.application

import java.util.concurrent.CompletableFuture as Pending // 잡는다 BlockingFuture

fun blockingDevices() {
    Thread.sleep(1) // 잡는다 ForbiddenMethodCall/domain-blocking
    Thread {} // 잡는다 ForbiddenMethodCall/domain-blocking
}

fun pendingWork(): Pending<Int>? = null // 잡는다 BlockingFuture

fun completedWork() = java.util.concurrent.CompletableFuture.completedFuture(1) // 잡는다 BlockingFuture
