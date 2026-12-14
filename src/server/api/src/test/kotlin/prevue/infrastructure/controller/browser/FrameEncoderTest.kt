package prevue.infrastructure.controller.browser

import prevue.application.port.MonotonicClock
import java.awt.image.BufferedImage
import java.io.ByteArrayInputStream
import javax.imageio.ImageIO
import kotlin.math.abs
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import prevue.daemon.fake.LaneSpy

@OptIn(ExperimentalCoroutinesApi::class)
@Timeout(20)
class FrameEncoderTest {
    private class Rig(scope: TestScope) {
        val done = ArrayList<FrameEncoder.Encoded>()
        val enc = FrameEncoder(MonotonicClock(System::nanoTime), scope.backgroundScope, StandardTestDispatcher(scope.testScheduler), {}) { done += it }
        val parts = ArrayList<FrameEncoder.Part>()
        val skipped get() = enc.dropped

        fun TestScope.settle() {
            while (true) {
                runCurrent()
                if (done.isEmpty()) return
                val batch = done.toList(); done.clear()
                for (e in batch) enc.finished(e)?.let { parts += it }
            }
        }
    }

    private fun img(w: Int, h: Int, rgb: Int) = BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB).apply {
        for (y in 0 until h) for (x in 0 until w) setRGB(x, y, rgb)
    }
    private fun size(p: FrameEncoder.Part) = ImageIO.read(ByteArrayInputStream(p.bytes)).let { it.width to it.height }

    @Test fun `폭을 들으면 그 폭으로 줄인 JPEG이고 모르면 원래 크기다`() = runTest {
        val r = Rig(this)
        with(r) {
            enc.submit(img(400, 800, 0xff336699.toInt()), png = false, width = null); settle()
            assertEquals(400 to 800, size(parts.last()))
            enc.submit(img(400, 800, 0xff336699.toInt()), png = false, width = 200); settle()
            assertEquals("image/jpeg", parts.last().type)
            assertEquals(200 to 400, size(parts.last()))
        }
    }

    @Test fun `멈춘 그림은 폭과 상관없이 원래 크기 PNG다`() = runTest {
        val r = Rig(this)
        with(r) {
            enc.submit(img(400, 800, 0xff336699.toInt()), png = true, width = 100); settle()
            assertEquals(1, parts.size)
            assertEquals("image/png", parts.single().type)
            assertEquals(400 to 800, size(parts.single()))
        }
    }

    @Test fun `밀려도 마지막에 맡긴 그림이 마지막에 나가고 버린 수를 센다`() = runTest {
        val r = Rig(this)
        with(r) {
            val colors = (1..40).map { 0xff000000.toInt() or (it * 6) }
            for (c in colors) enc.submit(img(30, 60, c), png = true, width = null)
            settle()
            assertEquals(colors.last(), ImageIO.read(ByteArrayInputStream(parts.last().bytes)).getRGB(0, 0))
            assertEquals(3, parts.size, "워커 둘이 처음 둘을, 줄의 마지막 하나를 그린다")
            assertEquals(colors.size - parts.size.toLong(), skipped)
            assertTrue(enc.idle)
        }
    }

    @Test fun `늦게 끝난 옛 그림은 새 그림 뒤에 나가지 않는다`() = runTest {
        val r = Rig(this)
        with(r) {
            enc.submit(img(30, 60, 0xff010101.toInt()), png = true, width = null)
            enc.submit(img(30, 60, 0xff020202.toInt()), png = true, width = null)
            runCurrent()
            val (old, new) = done.sortedBy { it.job.seq }; done.clear()
            assertEquals(0xff020202.toInt(), ImageIO.read(ByteArrayInputStream(enc.finished(new)!!.bytes)).getRGB(0, 0))
            assertEquals(null, enc.finished(old))
            assertEquals(1L, skipped)
        }
    }

    @Test fun `일꾼 수만큼의 encode 뷰를 스스로 청하고 그 뷰에서 그린다`() = runTest {
        val spy = LaneSpy(StandardTestDispatcher(testScheduler))
        val done = ArrayList<FrameEncoder.Encoded>()
        val enc = FrameEncoder(MonotonicClock(System::nanoTime), backgroundScope, spy, {}, workers = 3) { done += it }
        repeat(3) { enc.submit(img(30, 60, 0xff445566.toInt()), png = true, width = null) }
        runCurrent()
        assertEquals(listOf(3 to "prevue-encode"), spy.lanes())
        assertEquals(3, done.size, "일꾼 수만큼 맡기지 않고 한 장을 줄에 남겼다")
        assertTrue(spy.view("prevue-encode").dispatched > 0, "인코딩이 청한 뷰에서 돌지 않았다")
        assertEquals(0, spy.dispatched, "뷰를 거치지 않고 디스패처에 바로 올렸다")
    }

    @Test fun `끄면 돌던 인코딩은 보내지 않는다`() = runTest {
        val r = Rig(this)
        with(r) {
            enc.submit(img(120, 240, 0xff112233.toInt()), png = true, width = null)
            enc.reset()
            settle()
            assertTrue(parts.isEmpty(), "끈 뒤에 ${parts.size}장이 나갔다")
        }
    }

    @Test fun `어두운 그라데이션 JPEG의 8px 블록 경계 단차가 낮게 유지된다`() = runTest {
        val rig = Rig(this)
        val width = 320
        val height = 320
        val grad = BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB).apply {
            for (y in 0 until height) {
                for (x in 0 until width) {
                    val ratio = (x + y).toDouble() / (width + height)
                    val red = (14 + ratio * 54).toInt()
                    val green = (12 + ratio * 30).toInt()
                    val blue = (22 + ratio * 106).toInt()
                    setRGB(x, y, (0xff shl 24) or (red shl 16) or (green shl 8) or blue)
                }
            }
        }
        with(rig) {
            enc.submit(grad, png = false, width = null)
            settle()
            val part = parts.single()
            assertEquals("image/jpeg", part.type)
            val decoded = ImageIO.read(ByteArrayInputStream(part.bytes))
            var boundarySum = 0L
            var interiorSum = 0L
            var boundaryCount = 0
            var interiorCount = 0
            for (y in 0 until height) {
                for (x in 1 until width) {
                    val cur = decoded.getRGB(x, y)
                    val prev = decoded.getRGB(x - 1, y)
                    val step = abs(((cur shr 16) and 0xff) - ((prev shr 16) and 0xff)) +
                        abs(((cur shr 8) and 0xff) - ((prev shr 8) and 0xff)) +
                        abs((cur and 0xff) - (prev and 0xff))
                    if (x % 8 == 0) { boundarySum += step; boundaryCount++ } else { interiorSum += step; interiorCount++ }
                }
            }
            val blockRatio = (boundarySum.toDouble() / boundaryCount) / (interiorSum.toDouble() / interiorCount)
            assertTrue(blockRatio < 5.0, "8px 블록 경계 단차 비율이 높다: $blockRatio")
        }
    }
}
