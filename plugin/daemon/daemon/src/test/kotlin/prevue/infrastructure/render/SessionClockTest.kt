package prevue.infrastructure.render

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class SessionClockTest {
    @Test
    fun `advance 로 민 뒤에도 다음 틱은 실제 경과 시간을 따른다 — scroll 한 번이 세션 애니메이션을 멈추지 않는다`() {
        var nowNs = 0L
        val clock = SessionClock { nowNs }
        clock.next()
        val stepped = clock.advance(16_000_000)
        nowNs += 20_000_001
        assertEquals(20_000_001L, clock.next() - stepped)
    }

    @Test
    fun `step 은 걸음 모드라 다음 틱이 1µs 만 민다`() {
        var nowNs = 0L
        val clock = SessionClock { nowNs }
        val stepped = clock.step(16_000_000)
        nowNs += 20_000_000
        assertEquals(1_000L, clock.next() - stepped)
    }

    @Test
    fun `오래 쉬고 다음 프레임을 그려도 세션은 최대 100ms 전진한다`() {
        var nowNs = 0L
        val clock = SessionClock { nowNs }
        val previous = clock.next()
        nowNs += 300_000_000
        assertEquals(100_000_000L, clock.next() - previous)
    }
}
