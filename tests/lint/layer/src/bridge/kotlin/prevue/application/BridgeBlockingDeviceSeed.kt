package prevue.application

fun bridgeBlockingDevices() {
    Thread.sleep(1) // 잡는다 ForbiddenMethodCall/domain-blocking ThreadDevice
    Thread {} // 잡는다 ForbiddenMethodCall/domain-blocking ThreadDevice
}
