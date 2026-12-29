package prevue.application.domain.rule

import kotlin.math.hypot
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import prevue.application.domain.model.ChromeMark
import prevue.application.domain.model.DpBox

class StatusRowsTest {
    private val natural = listOf(5.0, 60.0, 30.0, 45.0)

    private fun bars(turns: Int): DeviceChrome.Bars {
        val (width, height) = if (turns % 2 == 0) 400.0 to 800.0 else 800.0 to 400.0
        return DeviceChrome.Bars(
            width, height, statusDp = 24.0, navDp = 24.0, side = null, sideDp = 0.0, placed = false, ios = false,
            cut = 0.0 to 0.0, radius = ChromeCamera.turned(natural, turns), topCam = null, lowCam = null,
        )
    }

    private fun inRound(bars: DeviceChrome.Bars, x: Double, y: Double): Boolean {
        val radius = bars.radius[if (x > bars.w / 2) 1 else 0]
        return hypot(x - x.coerceIn(radius, bars.w - radius), y - y.coerceAtLeast(radius)) <= radius + 1e-6
    }

    @Test fun `네 모서리가 다른 화면은 시계 방향으로 돌릴 때마다 왼쪽 아래 모서리가 왼쪽 위로 온다`() {
        assertEquals(
            listOf(listOf(5.0, 60.0, 30.0, 45.0), listOf(45.0, 5.0, 60.0, 30.0), listOf(30.0, 45.0, 5.0, 60.0), listOf(60.0, 30.0, 45.0, 5.0)),
            (0..3).map { ChromeCamera.turned(natural, it) },
        )
    }

    @Test fun `네 모서리가 다른 화면을 어느 쪽으로 돌려도 시각과 아이콘이 둥근 화면 안에 있다`() {
        (0..3).forEach { turns ->
            val turned = bars(turns)
            val (time, icons) = StatusRows.android(turned)
            time as ChromeMark.Time
            icons as ChromeMark.Icons
            val timeBox = DpBox(time.x, time.y - time.size * .65, time.size * 2.4, time.size * 1.3)
            val iconBox = DpBox(icons.x, icons.y, 46 * icons.scale, 13 * icons.scale)
            listOf(timeBox, iconBox).forEach {
                assertTrue(inRound(turned, it.x, it.y) && inRound(turned, it.x + it.w, it.y), "$turns 번 돌린 ${turned.radius} 에서 $it")
            }
        }
    }

    @Test fun `반경이 작은 쪽은 큰 쪽 모서리 때문에 더 들어오지 않는다`() {
        val (time, _) = StatusRows.android(bars(0))
        assertEquals(20.0, (time as ChromeMark.Time).x)
        val icons = StatusRows.android(bars(1))[1] as ChromeMark.Icons
        assertEquals(780.0, icons.x + 46 * icons.scale, 1e-9)
    }
}
