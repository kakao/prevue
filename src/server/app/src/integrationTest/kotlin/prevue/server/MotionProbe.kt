package prevue.server

import prevue.server.fake.observedSource
import java.io.File
import java.nio.ByteBuffer
import java.nio.file.Files
import java.security.MessageDigest
import kotlin.math.abs
import kotlin.math.max
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.condition.EnabledIf
import prevue.application.domain.model.Bitmap
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.ScreenSize
import prevue.application.domain.model.ViewNode
import prevue.application.domain.rule.NodeTarget
import prevue.application.port.LiveSession
import prevue.server.fake.realDispatchers
import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.render.RenderEngine

@Tag("manual")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@EnabledIf("prevue.server.MotionProbe#available")
class MotionProbe {
    private val out = Files.createTempDirectory("prevue-motion-probe").toFile()
    private val frameCount = Integer.getInteger("prevue.probe.frames", 60)
    private val stepMs = 16L
    private lateinit var engine: RenderEngine

    @BeforeAll
    fun up() {
        val (home, app) = PearlFixture.warmup()
        val (spec, onApp) = ClasspathSpec.forRender(home, app, File(out, "overlay"))
        assertTrue(onApp, "앱 덤프가 :feature:pearl를 담지 않는다")
        engine = RenderEngine(SystemClocks.monotonic, spec, PearlFixture.layoutlib()!!, out, realDispatchers)
    }

    @AfterAll
    fun down() {
        runCatching { runBlocking { engine.close() } }
        out.deleteRecursively()
    }

    @Test
    fun `SharedTransitionPreview 탭 모션 정착 계측`() = runBlocking {
        val file = PearlFixture.sharedTransition
        val spec = PreviewSpec(
            "com.example.pearl.feature.pearl.SharedTransitionPreviewsKt.SharedTransitionPreview",
            "ProbeSharedTap",
            emptyMap(),
            file.observedSource().id,
            0,
        )
        val session = engine.open(spec, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.out.ok, session.opened.out.message?.text)
            val before = session.tick(forceImage = true, stepMs = stepMs).image!!
            val look = session.look()
            val ballLine = PearlFixture.lineOf(file, "Box(")
            val ballNode = look.tree.nodes.single { it.file == file.name && it.line == ballLine && it.right > it.left }
            val (tapX, tapY) = NodeTarget.point(ballNode, look.tree)
            session.touch("tap", tapX, tapY)
            val metrics = measureFrames(session, before) { nodes ->
                val node = nodes.firstOrNull { it.file == file.name && it.line == ballLine && it.right > it.left }
                node?.let { Pair((it.left + it.right) / 2.0, (it.top + it.bottom) / 2.0) }
            }
            println(formatJson("shared_transition_tap", before, metrics))
        } finally {
            session.close()
        }
    }

    @Test
    fun `DrinkDetailPreview 크기 바꾸기 모션 정착 계측`() = runBlocking {
        val detailFile = PearlFixture.dir!!.resolve("feature/pearl/src/main/kotlin/com/example/pearl/feature/pearl/DrinkDetailScreen.kt")
        val spec = PreviewSpec(
            "com.example.pearl.feature.pearl.PearlPreviewsKt.DrinkDetailPreview",
            "ProbeDetailResize",
            mapOf("showBackground" to "true"),
            PearlFixture.board?.observedSource()?.id,
            0,
        ).let { ScreenSize.Dp(360, 780).applyTo(it) }
        val session = engine.open(spec, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.out.ok, session.opened.out.message?.text)
            val before = session.tick(forceImage = true, stepMs = stepMs).image!!
            val wide = ScreenSize.Dp(700, 780).applyTo(spec)
            assertTrue(session.resize(wide, 700, 780), "세션이 크기 바꾸기를 거절했다")
            val metrics = measureFrames(session, before) { nodes ->
                val root = nodes.firstOrNull { it.file == detailFile.name && it.right > it.left }
                root?.let { Pair((it.right - it.left).toDouble(), (it.bottom - it.top).toDouble()) }
            }
            println(formatJson("drink_detail_resize", before, metrics))
        } finally {
            session.close()
        }
    }

    private suspend fun measureFrames(
        session: LiveSession,
        before: Bitmap,
        track: (List<ViewNode>) -> Pair<Double, Double>?,
    ): ProbeMetrics {
        val startMd5 = md5Of(before)
        var previous = before
        var lastChangedFrame = 0
        var activeFrames = 0
        var lastImage = before
        val positions = ArrayList<Pair<Double, Double>>(frameCount)
        for (frame in 1..frameCount) {
            val current = session.tick(forceImage = true, stepMs = stepMs).image!!
            val nodes = session.look().tree.nodes
            track(nodes)?.let { positions.add(it) }
            if (!samePixels(previous, current)) {
                lastChangedFrame = frame
                activeFrames++
            }
            previous = current
            lastImage = current
        }
        val endMd5 = md5Of(lastImage)
        assertTrue(
            startMd5 != endMd5 || before.width != lastImage.width || before.height != lastImage.height,
            "계측 전 상태가 바뀌지 않았다 (md5=$startMd5, ${before.width}x${before.height})",
        )
        val overshootPx = computeOvershoot(positions)
        return ProbeMetrics(
            startWidth = before.width,
            startHeight = before.height,
            endWidth = lastImage.width,
            endHeight = lastImage.height,
            startMd5 = startMd5,
            endMd5 = endMd5,
            activeFrames = activeFrames,
            pixelStopFrame = lastChangedFrame,
            settleMs = lastChangedFrame * stepMs,
            overshootPx = overshootPx,
        )
    }

    private fun computeOvershoot(positions: List<Pair<Double, Double>>): Double {
        if (positions.size < 2) return 0.0
        val start = positions.first()
        val end = positions.last()
        var best = 0.0
        for (pos in positions) {
            best = max(best, axisOvershoot(start.first, end.first, pos.first))
            best = max(best, axisOvershoot(start.second, end.second, pos.second))
        }
        return best
    }

    private fun axisOvershoot(start: Double, end: Double, value: Double): Double {
        val delta = end - start
        if (abs(delta) < 1.0) return 0.0
        return if (delta > 0) max(0.0, value - end) else max(0.0, end - value)
    }

    private fun formatJson(scenario: String, before: Bitmap, metrics: ProbeMetrics): String =
        "MOTION_PROBE_JSON:{" +
            "\"scenario\":\"$scenario\"," +
            "\"frames\":$frameCount," +
            "\"stepMs\":$stepMs," +
            "\"stateVerified\":true," +
            "\"before\":{\"w\":${before.width},\"h\":${before.height},\"md5\":\"${metrics.startMd5}\"}," +
            "\"after\":{\"w\":${metrics.endWidth},\"h\":${metrics.endHeight},\"md5\":\"${metrics.endMd5}\"}," +
            "\"activeFrames\":${metrics.activeFrames}," +
            "\"pixelStopFrame\":${metrics.pixelStopFrame}," +
            "\"settleMs\":${metrics.settleMs}," +
            "\"overshootPx\":${"%.2f".format(metrics.overshootPx)}" +
            "}"

    private fun samePixels(first: Bitmap, second: Bitmap): Boolean =
        first.width == second.width &&
            first.height == second.height &&
            (0 until first.height step 4).all { row ->
                (0 until first.width step 4).all { col ->
                    first.pixels[row * first.width + col] == second.pixels[row * first.width + col]
                }
            }

    private fun md5Of(bitmap: Bitmap): String {
        val digest = MessageDigest.getInstance("MD5")
        val header = ByteBuffer.allocate(8).putInt(bitmap.width).putInt(bitmap.height).array()
        digest.update(header)
        val chunk = ByteBuffer.allocate(bitmap.pixels.size * 4)
        for (pixel in bitmap.pixels) chunk.putInt(pixel)
        digest.update(chunk.array())
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private data class ProbeMetrics(
        val startWidth: Int,
        val startHeight: Int,
        val endWidth: Int,
        val endHeight: Int,
        val startMd5: String,
        val endMd5: String,
        val activeFrames: Int,
        val pixelStopFrame: Int,
        val settleMs: Long,
        val overshootPx: Double,
    )

    companion object {
        @JvmStatic
        fun available(): Boolean = PearlFixture.available()
    }
}
