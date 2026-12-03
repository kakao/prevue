package prevue

import kotlin.synchronized as withMonitor

class SynchronizationSeed {
    fun synchronize(lock: Any) {
        kotlin.synchronized(this) { Unit } // 잡는다 SynchronizedThis
        kotlin.synchronized(lock) { Unit }
        withMonitor(this) { Unit } // 잡는다 SynchronizedThis
        withMonitor(block = {}, lock = this) // 잡는다 SynchronizedThis
    }
}
