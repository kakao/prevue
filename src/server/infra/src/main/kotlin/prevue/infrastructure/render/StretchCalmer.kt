package prevue.infrastructure.render

import android.animation.ValueAnimator

internal class StretchCalmer(
    private val log: (String) -> Unit,
    private val read: () -> Float = ValueAnimator::getDurationScale,
    private val write: (Float) -> Unit = ::writeScale,
) {
    var stilled = 0
        private set
    private var broken = false

    inline fun <T> still(block: () -> T): T {
        val was = swap(0f)
        try {
            return block()
        } finally {
            if (was != null) swap(was)
        }
    }

    @PublishedApi internal fun swap(to: Float): Float? {
        if (broken) return null
        return try {
            read().also {
                write(to)
                if (to == 0f) stilled++
            }
        } catch (failure: Exception) {
            fail(failure)
        } catch (failure: LinkageError) {
            fail(failure)
        }
    }

    private fun fail(cause: Throwable): Float? {
        broken = true
        log("오버스크롤 늘어남을 끄지 못했다 — 원래대로 늘어나게 그린다(느릴 수 있다): $cause")
        return null
    }

    private companion object {
        val setScale by lazy {
            ValueAnimator::class.java.getDeclaredMethod("setDurationScale", java.lang.Float.TYPE).apply { isAccessible = true }
        }

        fun writeScale(to: Float) {
            setScale.invoke(null, to)
        }
    }
}
