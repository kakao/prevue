package prevue

import kotlin.synchronized as withMonitor

class SynchronizationSeed {
    fun synchronize(lock: Any) {
        kotlin.synchronized(this) { Unit } // 잡는다 SynchronizedThis ThreadDevice
        kotlin.synchronized(lock) { Unit } // 잡는다 ThreadDevice
        withMonitor(this) { Unit } // 잡는다 SynchronizedThis ThreadDevice
        withMonitor(block = {}, lock = this) // 잡는다 SynchronizedThis ThreadDevice
    }
}
