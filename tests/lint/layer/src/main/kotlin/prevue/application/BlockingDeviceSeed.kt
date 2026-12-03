package prevue.application

import java.util.concurrent.CompletableFuture as Pending // 잡는다 BlockingFuture

fun blockingDevices() {
    Thread.sleep(1) // 잡는다 ForbiddenMethodCall/domain-blocking ThreadDevice
    Thread {} // 잡는다 ForbiddenMethodCall/domain-blocking ThreadDevice
}

fun pendingWork(): Pending<Int>? = null // 잡는다 BlockingFuture ThreadDevice

fun completedWork() = java.util.concurrent.CompletableFuture.completedFuture(1) // 잡는다 BlockingFuture ThreadDevice
