package prevue.infrastructure.controller.browser

import app.cash.turbine.ReceiveTurbine
import app.cash.turbine.TurbineContext
import app.cash.turbine.turbineScope
import prevue.server.fake.realMonotonic
import java.awt.image.BufferedImage
import prevue.domain.model.Bitmap
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import javax.imageio.ImageIO
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.onCompletion
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import prevue.domain.model.LiveFrame
import prevue.server.fake.awaitUntil
import prevue.server.fake.realDispatchers
import prevue.server.fake.dispatchersOn
import prevue.server.fake.LaneSpy
import prevue.common.PrevueDispatchers

@OptIn(ExperimentalCoroutinesApi::class)
@Timeout(20)
class FrameStreamerTest {
    private val screen = MutableStateFlow<LiveFrame?>(null)
    private val animating = MutableStateFlow(true)
    private val watching = MutableStateFlow(false)
    private var seq = 0L
    private val reading = ArrayList<ReceiveTurbine<*>>()

    private fun image(rgb: Int) = Bitmap(32, 32, IntArray(32 * 32) { rgb or 0xff000000.toInt() })

    private fun emit(rgb: Int, rest: Boolean = false) { screen.value = LiveFrame(++seq, image(rgb), rest) }

    private fun TestScope.streamer(): FrameStreamer =
        FrameStreamer(realMonotonic, screen, watching, backgroundScope, {}, dispatchersOn(StandardTestDispatcher(testScheduler)))

    private open class Received {
        private val content = ByteArrayOutputStream()
        @Volatile var closed = false
        val size: Int get() = content.size()
        fun bytes(): ByteArray = synchronized(content) { content.toByteArray() }
        open suspend fun take(pieces: List<ByteArray>) { synchronized(content) { pieces.forEach(content::write) } }
    }

    private fun <R : Received> TurbineContext.receive(scope: CoroutineScope, stream: FrameStreamer, received: R, viewer: String? = null): R {
        reading += stream.subscribe(viewer).onEach(received::take).onCompletion { received.closed = true }.testIn(scope)
        return received
    }

    private inner class Running(private val turbine: TurbineContext, private val test: TestScope) {
        fun receive(stream: FrameStreamer, viewer: String? = null): Received = receive(stream, Received(), viewer)
        fun receive(stream: FrameStreamer, received: Received, viewer: String? = null): Received =
            turbine.receive(test.backgroundScope, stream, received, viewer)
        fun streamer(): FrameStreamer = test.streamer()
        fun runCurrent() = test.runCurrent()
    }

    private suspend fun reading(use: suspend TurbineContext.() -> Unit): Unit = turbineScope {
        try { use() } finally { reading.forEach { it.cancelAndIgnoreRemainingEvents() } }
    }

    private fun running(use: suspend Running.() -> Unit) = runTest { reading { Running(this, this@runTest).use() } }

    @Test fun `보는 사람이 없으면 인코딩하지 않는다`() = running {
        val stream = streamer()
        receive(stream)
        repeat(20) { emit(it); runCurrent() }
        assertEquals(0L, stream.stats.value.encoded, "보지 않는데 인코딩했다")
        stream.stop(); runCurrent()
        val alone = streamer()
        watching.value = true
        repeat(20) { emit(it); runCurrent() }
        assertEquals(0L, alone.stats.value.encoded, "구독자 없이 인코딩했다")
    }

    @Test fun `빠르게 쏟아져도 마지막 프레임과 정착 PNG는 나간다`() = running {
        val stream = streamer()
        watching.value = true
        val received = receive(stream)
        runCurrent()
        repeat(200) { emit(0x101010 + it) }
        runCurrent()
        assertEquals("JPEG", lastType(received.bytes()))
        assertTrue(near(0x101010 + 199, lastPicture(received.bytes())!!.getRGB(16, 16)), "마지막 JPEG가 마지막 프레임이 아니다")
        repeat(50) { emit(0x202020 + it); if (it % 7 == 0) runCurrent() }
        emit(0x00ff00, rest = true)
        runCurrent()
        assertEquals("PNG", lastType(received.bytes()))
        assertEquals(0x00ff00, lastPicture(received.bytes())?.getRGB(0, 0)?.and(0xffffff))
        assertNull(mjpegError(received.bytes()))
        assertTrue(stream.stats.value.conflated > 0, "StateFlow가 덮은 프레임을 세지 않았다")
    }

    @Test fun `상태는 default 의 한 줄 뷰, 인코딩은 default 의 두 줄 뷰에서 돈다`() = runTest { reading {
        val default = LaneSpy(StandardTestDispatcher(testScheduler))
        val io = LaneSpy(StandardTestDispatcher(testScheduler))
        val stream = FrameStreamer(realMonotonic, screen, watching, backgroundScope, {}, PrevueDispatchers(io, default))
        watching.value = true
        val received = receive(backgroundScope, stream, Received())
        runCurrent()
        emit(0x0000ff)
        runCurrent()
        assertEquals("JPEG", lastType(received.bytes()))
        assertEquals(listOf(1 to "prevue-frames", 2 to "prevue-encode"), default.lanes())
        assertTrue(default.view("prevue-frames").dispatched > 0, "상태 코루틴이 청한 뷰에서 돌지 않았다")
        assertTrue(default.view("prevue-encode").dispatched > 0, "인코딩이 청한 뷰에서 돌지 않았다")
        assertEquals(0, default.dispatched, "뷰를 거치지 않고 default 에 바로 올렸다")
        assertEquals(emptyList<LaneSpy.View>(), io.views)
    } }

    @Test fun `새 구독자는 지금 화면부터 받는다`() = running {
        val stream = streamer()
        watching.value = true
        emit(0x0000ff, rest = true)
        runCurrent()
        val received = receive(stream)
        runCurrent()
        assertEquals(0x0000ff, lastPicture(received.bytes())?.getRGB(0, 0)?.and(0xffffff))
    }

    @Test fun `끄면 구독을 끊고 세션이 닫혀도 구독은 남는다`() = running {
        val stream = streamer()
        watching.value = true
        val received = receive(stream)
        runCurrent()
        screen.value = null
        runCurrent()
        assertTrue(stream.hasSubscribers)
        emit(0x00ff00, rest = true)
        runCurrent()
        assertEquals(0x00ff00, lastPicture(received.bytes())?.getRGB(0, 0)?.and(0xffffff), "다시 연 세션의 그림이 안 갔다")
        watching.value = false
        runCurrent()
        assertFalse(stream.hasSubscribers)
        assertTrue(received.closed)
    }

    @Test fun `같은 뷰어가 스트림을 새로 열면 그 뷰어의 옛 스트림을 닫는다`() = running {
        val stream = streamer()
        watching.value = true
        val old = receive(stream, "a")
        val other = receive(stream, "b")
        val plain = receive(stream)
        runCurrent()
        val again = receive(stream, "a")
        runCurrent()
        assertTrue(old.closed, "같은 뷰어의 옛 스트림이 남았다")
        assertFalse(again.closed || other.closed || plain.closed, "다른 뷰어 · 이름표 없는 구독을 끊었다")
        emit(0x00ff00, rest = true)
        runCurrent()
        for (received in listOf(again, other, plain)) assertEquals(0x00ff00, lastPicture(received.bytes())?.getRGB(0, 0)?.and(0xffffff))
    }

    @Test fun `작은 뷰어가 나중에 폭을 알려도 붙은 뷰어 중 가장 큰 폭으로 줄이고, 떠난 뷰어의 폭은 빠진다`() = running {
        val stream = streamer()
        watching.value = true
        var gone = false
        receive(stream, object : Received() {
            override suspend fun take(pieces: List<ByteArray>) { if (gone) throw IOException("closed") }
        }, "big")
        val small = receive(stream, "small")
        stream.viewport(300, "big")
        stream.viewport(100, "small")
        runCurrent()
        screen.value = LiveFrame(++seq, Bitmap(400, 400, IntArray(400 * 400)), false)
        runCurrent()
        assertEquals(300, lastPicture(small.bytes())?.width, "마지막에 알린 작은 폭으로 모두를 줄였다")
        gone = true
        screen.value = LiveFrame(++seq, Bitmap(400, 400, IntArray(400 * 400)), false)
        runCurrent()
        screen.value = LiveFrame(++seq, Bitmap(400, 400, IntArray(400 * 400)), false)
        runCurrent()
        assertEquals(100, lastPicture(small.bytes())?.width, "끊긴 뷰어의 폭이 남았다")
    }

    @Test fun `구독이 없는 뷰어 · 이름표 없는 폭은 줄이는 폭에 들지 않고, 같은 뷰어가 스트림을 새로 열어도 폭은 이어진다`() = running {
        val stream = streamer()
        watching.value = true
        receive(stream, "a")
        stream.viewport(200, "a")
        stream.viewport(380, "gone")
        stream.viewport(390)
        runCurrent()
        receive(stream, "a")
        val seen = receive(stream)
        runCurrent()
        screen.value = LiveFrame(++seq, Bitmap(400, 400, IntArray(400 * 400)), false)
        runCurrent()
        assertEquals(200, lastPicture(seen.bytes())?.width)
    }

    @Test fun `멈춘 뒤에 온 구독은 바로 닫는다`() = running {
        val stream = streamer()
        stream.stop()
        runCurrent()
        val received = receive(stream)
        assertTrue(received.closed)
    }

    @Test fun `느린 구독자가 다른 구독자를 막지 않는다`() = running {
        val stream = streamer()
        watching.value = true
        receive(stream, object : Received() {
            override suspend fun take(pieces: List<ByteArray>) = awaitCancellation()
        })
        val fast = receive(stream)
        runCurrent()
        repeat(30) { emit(0x101010 + it) }
        emit(0x00ff00, rest = true)
        runCurrent()
        assertEquals(0x00ff00, lastPicture(fast.bytes())?.getRGB(0, 0)?.and(0xffffff))
    }

    @Test fun `그림이 쉼 없이 바뀌어도 느린 구독자의 MJPEG가 깨지지 않는다`() {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        try { runBlocking { reading { readWhileMoving(scope) } } } finally { scope.cancel() }
    }

    private suspend fun TurbineContext.readWhileMoving(scope: CoroutineScope) {
        val stream = FrameStreamer(realMonotonic, screen, watching, scope, {}, realDispatchers)
        watching.value = true
        val warm = receive(scope, stream, Received())
        val busy = Thread {
            var color = 0
            while (!Thread.currentThread().isInterrupted) {
                val sent = warm.size
                emit(color++)
                while (warm.size == sent && !Thread.currentThread().isInterrupted) Thread.onSpinWait()
            }
        }.apply { isDaemon = true; start() }
        try {
            awaitUntil("애니메이션이 스트림에 흐르기") { parts(warm.bytes()).size >= 3 }
            repeat(10) {
                val slow = receive(scope, stream, Slow())
                awaitUntil("느린 구독자가 그림 몇 장을 받기", pollMs = 10) { parts(slow.bytes()).size >= 4 }
                val broken = mjpegError(slow.bytes())
                assertTrue(broken == null, "구독 ${it + 1}번째: $broken")
            }
        } finally { animating.value = false; busy.interrupt(); busy.join(); stream.stop(); stream.awaitStopped() }
    }

    private inner class Slow : Received() {
        override suspend fun take(pieces: List<ByteArray>) {
            for (piece in pieces) {
                super.take(listOf(piece))
                val at = screen.value?.seq
                withContext(Dispatchers.IO) { awaitUntil("느린 연결이 쓰는 사이 다음 그림") { screen.value?.seq != at || !animating.value } }
            }
        }
    }

    private fun parts(bytes: ByteArray): List<String> {
        val text = String(bytes, Charsets.ISO_8859_1)
        return text.removePrefix(BOUNDARY).split("\r\n$BOUNDARY").map { it.removePrefix(PART_HEAD) }
    }

    private fun near(want: Int, got: Int) = (0..16 step 8).all { sh -> kotlin.math.abs((want shr sh and 0xff) - (got shr sh and 0xff)) <= 4 }

    private fun lastBody(bytes: ByteArray): String? = parts(bytes).dropLast(1).lastOrNull()

    private fun lastType(bytes: ByteArray): String? = lastBody(bytes)?.let { if (it.startsWith("\u0089PNG")) "PNG" else "JPEG" }

    private fun lastPicture(bytes: ByteArray): BufferedImage? =
        lastBody(bytes)?.let { ImageIO.read(ByteArrayInputStream(it.toByteArray(Charsets.ISO_8859_1))) }

    private fun mjpegError(bytes: ByteArray): String? {
        val text = String(bytes, Charsets.ISO_8859_1)
        if (!text.startsWith(BOUNDARY)) return "첫 경계가 아니다"
        val parts = text.substring(BOUNDARY.length).split("\r\n$BOUNDARY")
        for ((index, part) in parts.withIndex()) {
            if (!part.startsWith(PART_HEAD)) return if (index == parts.lastIndex && PART_HEAD.startsWith(part)) null else "파트 $index 의 머리가 깨졌다"
            val body = part.substring(PART_HEAD.length)
            if (index == parts.lastIndex) return null
            val jpeg = body.startsWith("ÿØ") && body.endsWith("ÿÙ")
            val png = body.startsWith("\u0089PNG") && body.endsWith("IEND®B`\u0082")
            if (!jpeg && !png) return "파트 $index 의 몸이 온전한 그림이 아니다(${body.length}B)"
        }
        return null
    }

    private companion object {
        const val BOUNDARY = "--prevueframe\r\n"
        const val PART_HEAD = "Content-Type: image/jpeg\r\n\r\n"
    }
}
