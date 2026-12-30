package prevue.infrastructure.render

import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewGroup
import prevue.domain.model.Popup

internal class WheelInput(private val rendered: () -> Any?) {
    private val warnOnce = WarnOnce("휠을 받을 창을 가리지 못했다 — 본문 창에 넣는다")
    private var lastMs = Long.MIN_VALUE

    fun roll(content: ViewGroup, x: Int, y: Int, dx: Float, dy: Float) {
        val floating = floatingAt(content, x, y)
        val target = floating?.view ?: content
        val place = floating?.place ?: ComposeWindow.CONTENT
        val ms = maxOf(SystemClock.uptimeMillis(), lastMs + 1).also { lastMs = it }
        val cfg = ViewConfiguration.get(content.context)
        fun send(action: Int, axes: MotionEvent.PointerCoords.() -> Unit = {}) = dispatch(target, event(ms, action, x - place.left, y - place.top, axes))
        send(MotionEvent.ACTION_SCROLL) {
            setAxisValue(MotionEvent.AXIS_VSCROLL, -dy / cfg.scaledVerticalScrollFactor)
            setAxisValue(MotionEvent.AXIS_HSCROLL, dx / cfg.scaledHorizontalScrollFactor)
        }
        send(MotionEvent.ACTION_HOVER_MOVE)
        send(MotionEvent.ACTION_HOVER_EXIT)
    }

    fun popupAt(content: ViewGroup, x: Int, y: Int): Popup? = floatingAt(content, x, y)?.let { Popup(it.place.id, it.box) }

    private fun floatingAt(content: ViewGroup, x: Int, y: Int): FloatingWindow? = try {
        ComposeWindows.floating(content).takeIf { it.isNotEmpty() }?.let { floating ->
            val receiver = rendered()?.let { Receiver.at(it, x, y) }
            floating.firstOrNull { it.view === receiver?.root }
        }
    } catch (failure: Exception) {
        warnOnce(failure)
        null
    }

    private fun event(ms: Long, action: Int, x: Int, y: Int, axes: MotionEvent.PointerCoords.() -> Unit): MotionEvent {
        val props = arrayOf(MotionEvent.PointerProperties().apply { id = 0; toolType = MotionEvent.TOOL_TYPE_MOUSE })
        val coords = arrayOf(MotionEvent.PointerCoords().apply { this.x = x.toFloat(); this.y = y.toFloat(); axes() })
        return MotionEvent.obtain(ms, ms, action, 1, props, coords, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_MOUSE, 0)
    }

    private fun dispatch(root: ViewGroup, event: MotionEvent) {
        try { root.dispatchGenericMotionEvent(event) } finally { event.recycle() }
    }
}
