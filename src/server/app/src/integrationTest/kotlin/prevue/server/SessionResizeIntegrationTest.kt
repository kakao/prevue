package prevue.server

import prevue.server.fake.observedSource
import java.io.File
import java.nio.file.Files
import kotlin.math.roundToInt
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.condition.EnabledIf
import prevue.application.domain.model.LiveTree
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.ScreenSize
import prevue.application.domain.model.ViewNode
import prevue.application.domain.rule.NodeTarget
import prevue.application.port.LiveSession
import prevue.server.fake.realDispatchers
import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.render.RenderEngine
import prevue.infrastructure.render.RenderOutputs

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@EnabledIf("prevue.server.SessionResizeIntegrationTest#available")
class SessionResizeIntegrationTest {
    private val out = Files.createTempDirectory("prevue-resize").toFile()
    private lateinit var engine: RenderEngine
    private lateinit var board: File
    private val density = 2.625

    @BeforeAll fun up() {
        val (home, app) = PearlFixture.warmup()
        val (spec, onApp) = ClasspathSpec.forRender(home, app, File(out, "overlay"))
        assertTrue(onApp, "앱 덤프가 :feature:pearl를 담지 않는다")
        engine = RenderEngine(SystemClocks.monotonic, spec, PearlFixture.layoutlib()!!, out, realDispatchers)
        board = PearlFixture.board!!
    }

    @AfterAll fun down() {
        runCatching { runBlocking { engine.close() } }
        out.deleteRecursively()
    }

    private fun preview(fqn: String, id: String, file: File? = board) =
        PreviewSpec(fqn, id, mapOf("showBackground" to "true"), file?.observedSource()?.id, 0).let { ScreenSize.Dp(360, 780).applyTo(it) }

    private fun unsized(fqn: String, id: String, file: File? = board) = PreviewSpec(fqn, id, mapOf("showBackground" to "true"), file?.observedSource()?.id, 0)

    private fun px(dp: Int) = (dp * density).roundToInt()

    private fun LiveSession.settle() {
        var still = 0
        repeat(MAX_TICKS) {
            if (tick().idle) still++ else still = 0
            if (still >= 2) return
        }
    }

    private fun LiveSession.resizeTo(base: PreviewSpec, widthDp: Int, heightDp: Int): PreviewSpec {
        val next = ScreenSize.Dp(widthDp, heightDp).applyTo(base)
        assertTrue(resize(next, widthDp, heightDp), "세션이 크기 바꾸기를 거절했다")
        settle()
        return next
    }

    private fun cards(tree: LiveTree): List<ViewNode> = tree.nodes.filter { it.name == "DrinkCard" }

    private fun columns(tree: LiveTree): Int {
        val row = cards(tree).filter { NodeTarget.shown(it, tree) }.minOf { it.top }
        return cards(tree).count { it.top == row }
    }

    private fun chips(tree: LiveTree): Int = tree.nodes.count { it.name == "PearlChip" }

    private fun firstShown(tree: LiveTree): Int = tree.states.single { it.vertical }.items.minOf { it.index }

    private fun wide(tree: LiveTree): Boolean {
        val chips = tree.nodes.filter { it.name == "PearlChip" }
        assertTrue(chips.isNotEmpty(), "상세가 열려 있지 않다 — ${tree.nodes.map { it.name }.distinct()}")
        return chips.minOf { it.left } > tree.width * 2 / 5
    }

    @Test fun `세션을 다시 열지 않고 넓히면 그리드 열 수가 바뀌고 굴린 위치가 남고 그림은 새 크기다`() = runBlocking {
        val base = preview("com.example.pearl.feature.pearl.PearlPreviewsKt.PearlListPreview", "ResizeList")
        val session = engine.open(base, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.ok, session.opened.message?.text)
            session.settle()
            val before = session.look().tree
            assertEquals(2, columns(before))
            val grid = cards(before).first()
            repeat(SCROLL_STEPS) { session.scroll((grid.left + grid.right) / 2, (grid.top + grid.bottom) / 2, 0f, SCROLL_PX); session.settle() }
            assertTrue(firstShown(session.look().tree) > 0, "그리드를 굴리지 못했다")

            session.resizeTo(base, 700, 780)
            val look = session.look()
            assertEquals(px(700) to px(780), look.out.width to look.out.height)
            assertEquals(3, columns(look.tree))
            assertTrue(firstShown(look.tree) > 0, "굴린 위치가 처음으로 돌아갔다")
            assertTrue(cards(look.tree).any { NodeTarget.shown(it, look.tree) }, "넓힌 뒤 보이는 카드가 없다")
            val frame = session.tick(forceImage = true).image!!
            assertEquals(px(700) to px(780), frame.width to frame.height)
            assertEquals(px(700), engine.written(look.out).let { javax.imageio.ImageIO.read(it.image!!.asFile()).width })

            session.resizeTo(base, 360, 780)
            assertEquals(2, columns(session.look().tree))
        } finally {
            session.close()
        }
    }

    @Test fun `열어 둔 상세는 넓혀도 남고 600dp를 넘으면 두 칸 배치가 되며 넓힌 뒤 터치 좌표가 맞는다`() = runBlocking {
        val app = PearlFixture.appCopy(File(out, "app"))
        val base = preview("com.example.pearl.MainActivityKt.MainActivityPreview", "ResizeApp", file = app)
        val session = engine.open(base, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.ok, session.opened.message?.text)
            session.settle()
            val list = session.look().tree
            val card = cards(list).first { NodeTarget.shown(it, list) }
            val (x, y) = NodeTarget.point(card, list)
            session.touch("tap", x, y)
            session.settle()
            assertTrue(!wide(session.look().tree), "360dp 상세가 두 칸이다")

            session.resizeTo(base, 700, 780)
            assertTrue(wide(session.look().tree), "700dp 상세가 두 칸이 아니다")

            val back = session.look().tree.nodes.single { it.name == "BackButton" }
            val (bx, by) = NodeTarget.point(back, session.look().tree)
            session.touch("tap", bx, by)
            session.settle()
            val after = session.look().tree
            assertTrue(after.nodes.none { it.name == "BackButton" }, "넓힌 뒤 뒤로 단추를 눌러도 상세가 닫히지 않았다")
            assertEquals(3, columns(after))
        } finally {
            session.close()
        }
    }

    @Test fun `넓힌 크기의 첫 틱이 이미 새 열 수라 다음 틱은 그림을 바꾸지 않는다`() = runBlocking {
        val base = preview("com.example.pearl.feature.pearl.PearlPreviewsKt.PearlListPreview", "ResizeFirstTick")
        val session = engine.open(base, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.ok, session.opened.message?.text)
            session.settle()
            for ((widthDp, expected) in listOf(700 to 3, 360 to 2, 720 to 3)) {
                assertTrue(session.resize(ScreenSize.Dp(widthDp, 780).applyTo(base), widthDp, 780), "세션이 크기 바꾸기를 거절했다")
                val first = session.tick(forceImage = true)
                val second = session.tick()
                assertTrue(first.changed, "${widthDp}dp 첫 틱이 그림을 바꾸지 않았다")
                val look = session.look()
                assertEquals(expected, columns(look.tree))
                val firstPixels = RenderOutputs.pixelHash(checkNotNull(first.image).pixels)
                assertEquals(look.out.pixels, firstPixels, "${widthDp}dp 첫 틱의 그림이 새 열로 배치한 그림과 다르다")
                assertTrue(!second.changed, "${widthDp}dp 둘째 틱이 그림을 또 바꿨다")
                session.settle()
            }
        } finally {
            session.close()
        }
    }

    @Test fun `창 크기 클래스로 갈리는 두 칸 틀은 세션을 유지한 채 넓혀도 새로 연 것처럼 두 칸이 된다`() = runBlocking {
        val base = preview("com.example.pearl.feature.pearl.AdaptiveScaffoldPreviewsKt.AdaptiveScaffoldPearlPreview", "ResizeScaffold")
        val session = engine.open(base, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.ok, session.opened.message?.text)
            assertTrue(!session.opened.reopensToResize, "값으로 칸을 정하는 틀이 다시 열어야 한다고 알렸다")
            session.settle()
            assertEquals(0, chips(session.look().tree))
            session.resizeTo(base, 900, 780)
            repeat(PANE_TICKS) { session.tick(stepMs = PANE_STEP_MS) }
            assertTrue(chips(session.look().tree) > 0, "900dp로 넓혀도 상세 칸이 열리지 않았다")
            session.resizeTo(base, 500, 780)
            repeat(PANE_TICKS) { session.tick(stepMs = PANE_STEP_MS) }
            assertEquals(0, chips(session.look().tree))
        } finally {
            session.close()
        }
    }

    @Test fun `내비게이터가 칸 상태를 쥔 두 칸 틀은 크기를 바꿀 때 다시 열어야 한다고 첫 그림에 싣는다`() = runBlocking {
        val session = engine.open(preview("com.example.pearl.feature.pearl.AdaptiveScaffoldPreviewsKt.NavigableScaffoldPearlPreview", "ResizeNavigable"), interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.ok, session.opened.message?.text)
            assertTrue(session.opened.reopensToResize, "내비게이터 틀이 다시 열어야 한다고 알리지 않았다")
        } finally {
            session.close()
        }
    }

    @Test fun `크기 인자 없는 원래 크기에서 그 자리에서 dp로 바꾼 그림은 그 크기로 새로 연 그림과 같다`() = runBlocking {
        val cases = listOf(
            unsized("com.example.pearl.feature.pearl.PearlPreviewsKt.PearlListPreview", "UnsizedList") to (700 to 780),
            unsized("com.example.pearl.feature.pearl.showcase.ComponentPreviewsKt.MenuCardsPreview", "UnsizedCards") to (420 to 900),
        )
        for ((base, size) in cases) {
            val (widthDp, heightDp) = size
            val session = engine.open(base, interactive = true, ownLoader = false)
            val kept = try {
                assertTrue(session.opened.ok, session.opened.message?.text)
                session.settle()
                session.resizeTo(base, widthDp, heightDp)
                session.look().out
            } finally {
                session.close()
            }
            val fresh = engine.open(ScreenSize.Dp(widthDp, heightDp).applyTo(base), interactive = true, ownLoader = false)
            try {
                assertTrue(fresh.opened.ok, fresh.opened.message?.text)
                fresh.settle()
                val opened = fresh.look().out
                assertEquals(px(widthDp) to px(heightDp), kept.width to kept.height, "${base.previewId} 크기가 다르다")
                assertEquals(opened.width to opened.height, kept.width to kept.height, "${base.previewId} 새로 연 그림과 크기가 다르다")
                assertEquals(opened.pixels, kept.pixels, "${base.previewId} 그 자리에서 바꾼 그림이 새로 연 그림과 다르다")
            } finally {
                fresh.close()
            }
        }
    }

    @Test fun `크기 인자 없는 원래 크기에서 dp로 넓혀도 굴린 위치가 남는다`() = runBlocking {
        val base = unsized("com.example.pearl.feature.pearl.PearlPreviewsKt.PearlListPreview", "UnsizedScroll")
        val session = engine.open(base, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.ok, session.opened.message?.text)
            session.settle()
            val grid = cards(session.look().tree).first()
            repeat(SCROLL_STEPS) { session.scroll((grid.left + grid.right) / 2, (grid.top + grid.bottom) / 2, 0f, SCROLL_PX); session.settle() }
            assertTrue(firstShown(session.look().tree) > 0, "그리드를 굴리지 못했다")
            session.resizeTo(base, 700, 780)
            assertEquals(3, columns(session.look().tree))
            assertTrue(firstShown(session.look().tree) > 0, "굴린 위치가 처음으로 돌아갔다")
        } finally {
            session.close()
        }
    }

    @Test fun `크기 인자 없는 원래 크기에서 처음 넓힐 때도 화면이 여러 프레임에 걸쳐 움직인다`() = runBlocking {
        val base = unsized("com.example.pearl.feature.pearl.CafeCounterPreviewsKt.CafeCounterPreview", "UnsizedCafe")
        val session = engine.open(base, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.ok, session.opened.message?.text)
            session.settle()
            val next = ScreenSize.Dp(700, 780).applyTo(base)
            assertTrue(session.resize(next, 700, 780), "세션이 크기 바꾸기를 거절했다")
            val frames = List(MOTION_FRAMES) { RenderOutputs.pixelHash(checkNotNull(session.tick(forceImage = true, stepMs = MOTION_STEP_MS).image).pixels) }
            session.settle()
            val last = RenderOutputs.pixelHash(checkNotNull(session.tick(forceImage = true).image).pixels)
            val between = frames.drop(1).filter { it != frames.first() && it != last }
            assertTrue(between.distinct().size >= 2, "넓힌 뒤 처음과 끝 사이의 그림이 ${between.distinct().size}장뿐이다")
        } finally {
            session.close()
        }
    }

    companion object {
        private const val MAX_TICKS = 240
        private const val PANE_TICKS = 60
        private const val PANE_STEP_MS = 16L
        private const val SCROLL_STEPS = 3
        private const val SCROLL_PX = 600f
        private const val MOTION_FRAMES = 30
        private const val MOTION_STEP_MS = 16L

        @JvmStatic fun available() = PearlFixture.available()
    }
}
