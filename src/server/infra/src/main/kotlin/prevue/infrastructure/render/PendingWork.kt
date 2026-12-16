package prevue.infrastructure.render

import android.os.Handler
import android.util.SparseArray
import com.android.layoutlib.bridge.util.ChoreographerCallbacks
import com.android.layoutlib.bridge.util.HandlerMessageQueue

internal fun SessionSurfaces.queuedMessages(queue: HandlerMessageQueue): Int {
    val queues = messageQueues.value.get(queue) as Map<*, *>
    return synchronized(queues) {
        queues.entries.sumOf { (handler, messages) ->
            if ((handler as Handler).looper.thread.name == SYNC_TIMEOUT_THREAD) 0 else (messages as Collection<*>).size
        }
    }
}

internal fun SessionSurfaces.queuedCallbacks(callbacks: ChoreographerCallbacks): Int {
    val queues = callbackQueues.value.get(callbacks) as SparseArray<*>
    return synchronized(queues) { (0 until queues.size()).sumOf { (queues.valueAt(it) as Collection<*>).size } }
}

// 외부: layoutlib 17.1 은 창을 다시 배치할 때마다 SurfaceSyncGroup 의 1초 시간 초과를 세션 큐에 넣는다
private const val SYNC_TIMEOUT_THREAD = "SurfaceSyncGroupTimer"
