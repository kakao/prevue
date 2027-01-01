package prevue.common

import java.util.concurrent.Future // 잡는다 BlockingFuture

fun blocking() {
    Thread.sleep(1) // 잡는다 ForbiddenMethodCall/domain-blocking ThreadDevice
}
