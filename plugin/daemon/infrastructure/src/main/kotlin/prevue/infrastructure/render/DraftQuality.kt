package prevue.infrastructure.render

import com.android.tools.rendering.RenderTask
import prevue.application.port.MonotonicClock

internal class DraftQuality(private val monotonic: MonotonicClock, private val task: RenderTask) {
    private var untilNs = Long.MIN_VALUE
    private var quality = FULL

    fun hold() { untilNs = monotonic.nowNs() + HOLD_NS }

    fun sharpen() { untilNs = Long.MIN_VALUE }

    fun forFrame(): Boolean {
        set(if (monotonic.nowNs() < untilNs) DRAFT else FULL)
        return quality != FULL
    }

    fun full() { sharpen(); set(FULL) }

    private fun set(next: Float) {
        if (next == quality) return
        quality = next
        task.setQuality(next)
    }

    private companion object {
        const val FULL = 1f
        const val DRAFT = 0.4f
        const val HOLD_NS = 60_000_000L
    }
}
