package prevue.infrastructure.render

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class StretchCalmerTest {
    private var scale = 1f
    private val logs = mutableListOf<String>()
    private val calmer = StretchCalmer({ logs += it }, { scale }, { scale = it })

    @Test fun `블록 안에서는 배율이 0이고 끝나면 원래 배율로 돌아온다`() {
        scale = 0.5f
        val inside = calmer.still { scale }
        assertEquals(0f, inside)
        assertEquals(0.5f, scale)
        assertEquals(1, calmer.stilled)
        assertTrue(logs.isEmpty())
    }

    @Test fun `블록이 던져도 원래 배율로 돌아온다`() {
        assertThrows(IllegalStateException::class.java) { calmer.still { error("입력 실패") } }
        assertEquals(1f, scale)
    }

    @Test fun `겹쳐 불러도 바깥 블록이 끝나야 원래 배율로 돌아온다`() {
        val between = calmer.still {
            calmer.still { }
            scale
        }
        assertEquals(0f, between)
        assertEquals(1f, scale)
    }

    @Test fun `배율을 못 바꾸면 한 번 알리고 그 뒤로는 건드리지 않은 채 블록만 돈다`() {
        var reads = 0
        val broken = StretchCalmer({ logs += it }, { reads++; throw NoClassDefFoundError("ValueAnimator") }, { scale = it })
        assertEquals(1, broken.still { 1 })
        assertEquals(2, broken.still { 2 })
        assertEquals(1, reads)
        assertEquals(1, logs.size)
        assertEquals(0, broken.stilled)
        assertEquals(1f, scale)
    }
}
