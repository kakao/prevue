package prevue.server

import prevue.server.fake.observedSource
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.condition.EnabledIf
import prevue.application.domain.model.Bitmap
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.ScreenSize
import prevue.application.domain.rule.NodeTarget
import prevue.server.fake.realDispatchers
import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.render.RenderEngine

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@EnabledIf("prevue.server.AnimatedContentIntegrationTest#available")
class AnimatedContentIntegrationTest {
    private val out = Files.createTempDirectory("prevue-animated").toFile()
    private lateinit var engine: RenderEngine

    @BeforeAll fun up() {
        val (home, app) = PearlFixture.warmup()
        val (spec, onApp) = ClasspathSpec.forRender(home, app, File(out, "overlay"))
        assertTrue(onApp, "앱 덤프가 :feature:pearl를 담지 않는다")
        engine = RenderEngine(SystemClocks.monotonic, spec, PearlFixture.layoutlib()!!, out, realDispatchers)
    }

    @AfterAll fun down() {
        runCatching { runBlocking { engine.close() } }
        out.deleteRecursively()
    }

    @Test fun `인터랙티브에서 SharedTransitionPreview를 탭하면 16ms 걸음으로 여러 프레임에 걸쳐 바뀐다`() = runBlocking {
        val file = PearlFixture.sharedTransition
        val spec = PreviewSpec("com.example.pearl.feature.pearl.SharedTransitionPreviewsKt.SharedTransitionPreview", "AnimatedShared", emptyMap(), file.observedSource().id, 0)
        val session = engine.open(spec, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.out.ok, session.opened.out.message?.text)
            val before = session.tick(forceImage = true, stepMs = 16).image!!
            val look = session.look()
            val ballLine = PearlFixture.lineOf(file, "Box(")
            val ballNode = look.tree.nodes.single { it.file == file.name && it.line == ballLine && it.right > it.left }
            val (tapX, tapY) = NodeTarget.point(ballNode, look.tree)
            session.touch("tap", tapX, tapY)
            val frames = (1..30).map { session.tick(forceImage = true, stepMs = 16).image!! }
            val end = frames.last()
            assertFalse(samePixels(before, end), "탭 후에도 화면이 바뀌지 않았다")
            val distinct = frames.count { !samePixels(it, before) && !samePixels(it, end) }
            assertTrue(distinct > 0, "중간 프레임이 처음·끝과 다른 것이 없다 — 첫 프레임에 끝났다")
        } finally {
            session.close()
        }
    }

    @Test fun `인터랙티브에서 DrinkDetailPreview를 600dp 넘게 키우면 여러 프레임에 걸쳐 바뀐다`() = runBlocking {
        val detailFile = PearlFixture.dir!!.resolve("feature/pearl/src/main/kotlin/com/example/pearl/feature/pearl/DrinkDetailScreen.kt")
        val narrowLine = PearlFixture.lineOf(detailFile, "Column(Modifier.fillMaxSize().verticalScroll(scroll)) {")
        val wideLine = PearlFixture.lineOf(detailFile, "Row(Modifier.fillMaxSize()) {")
        val spec = PreviewSpec(
            "com.example.pearl.feature.pearl.PearlPreviewsKt.DrinkDetailPreview",
            "AnimatedDetail",
            mapOf("showBackground" to "true"),
            PearlFixture.board?.observedSource()?.id,
            0,
        ).let { ScreenSize.Dp(360, 780).applyTo(it) }
        val session = engine.open(spec, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.out.ok, session.opened.out.message?.text)
            val before = session.tick(forceImage = true, stepMs = 16).image!!
            val wide = ScreenSize.Dp(700, 780).applyTo(spec)
            assertTrue(session.resize(wide, 700, 780), "세션이 크기 바꾸기를 거절했다")
            val first = session.tick(forceImage = true).image!!
            val midLines = session.look().tree.nodes.filter { it.file == detailFile.name }.map { it.line }.toSet()
            assertTrue(narrowLine in midLines && wideLine in midLines, "첫 틱에 AnimatedContent가 이미 끝났다 — lines=$midLines")
            val frames = listOf(first) + (2..30).map { session.tick(forceImage = true, stepMs = 16).image!! }
            val end = frames.last()
            assertFalse(samePixels(before, end), "크기를 키운 뒤에도 화면이 바뀌지 않았다")
            val distinct = frames.count { !samePixels(it, before) && !samePixels(it, end) }
            assertTrue(distinct > 0, "크기 전환 중간 프레임이 처음·끝과 다른 것이 없다 — 첫 프레임에 끝났다")
            val rested = (1..10).map { session.tick(forceImage = false, stepMs = 16) }.last()
            assertTrue(rested.idle, "전환이 끝났는데 멈춤이 아니다 — 메시지 ${rested.handlerQueue} · 콜백 ${rested.choreographerQueue}")
        } finally {
            session.close()
        }
    }

    private fun samePixels(first: Bitmap, second: Bitmap): Boolean =
        first.width == second.width &&
            first.height == second.height &&
            (0 until first.height step 4).all { row -> (0 until first.width step 4).all { col -> first.pixels[row * first.width + col] == second.pixels[row * second.width + col] } }

    companion object {
        @JvmStatic fun available(): Boolean = PearlFixture.available()
    }
}
