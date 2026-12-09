package prevue.infrastructure.render

import android.view.InputDevice
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewGroup

internal object MouseWheel {
    fun dispatch(root: ViewGroup, ms: Long, x: Int, y: Int, dx: Float, dy: Float) {
        val cfg = ViewConfiguration.get(root.context)
        send(root, mouseEvent(ms, MotionEvent.ACTION_SCROLL, x, y) {
            setAxisValue(MotionEvent.AXIS_VSCROLL, -dy / cfg.scaledVerticalScrollFactor)
            setAxisValue(MotionEvent.AXIS_HSCROLL, dx / cfg.scaledHorizontalScrollFactor)
        })
        for (action in intArrayOf(MotionEvent.ACTION_HOVER_MOVE, MotionEvent.ACTION_HOVER_EXIT)) {
            send(root, mouseEvent(ms, action, x, y))
        }
    }

    private fun mouseEvent(ms: Long, action: Int, x: Int, y: Int, axes: MotionEvent.PointerCoords.() -> Unit = {}): MotionEvent {
        val props = arrayOf(MotionEvent.PointerProperties().apply { id = 0; toolType = MotionEvent.TOOL_TYPE_MOUSE })
        val coords = arrayOf(MotionEvent.PointerCoords().apply { this.x = x.toFloat(); this.y = y.toFloat(); axes() })
        return MotionEvent.obtain(ms, ms, action, 1, props, coords, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_MOUSE, 0)
    }

    private fun send(root: ViewGroup, ev: MotionEvent) {
        try { root.dispatchGenericMotionEvent(ev) } finally { ev.recycle() }
    }
}
