package prevue.daemon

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
import prevue.daemon.fake.realDispatchers
import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.render.RenderEngine

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@EnabledIf("prevue.daemon.SessionResizeIntegrationTest#available")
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
        PreviewSpec(fqn, id, mapOf("showBackground" to "true"), file, 0).let { ScreenSize.Dp(360, 780).applyTo(it) }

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
            assertEquals(px(700), engine.written(look.out).let { javax.imageio.ImageIO.read(it.image!!).width })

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
                assertTrue(session.tick().changed, "${widthDp}dp 첫 틱이 그림을 바꾸지 않았다")
                assertTrue(!session.tick().changed, "${widthDp}dp 둘째 틱이 그림을 또 바꿨다")
                assertEquals(expected, columns(session.look().tree))
                session.settle()
            }
        } finally {
            session.close()
        }
    }

    @Test fun `초안 크기는 줄인 그림으로 그리고 잠잠해지거나 누르면 온전한 그림으로 돌아온다`() = runBlocking {
        val base = preview("com.example.pearl.feature.pearl.PearlPreviewsKt.PearlListPreview", "ResizeDraft")
        val session = engine.open(base, interactive = true, ownLoader = false)
        try {
            assertTrue(session.opened.ok, session.opened.message?.text)
            session.settle()
            assertTrue(session.resize(ScreenSize.Dp(700, 780).applyTo(base), 700, 780, draft = true), "세션이 크기 바꾸기를 거절했다")
            val draft = session.tick(forceImage = true).image!!
            assertTrue(draft.width < px(700), "초안 그림이 줄지 않았다 — ${draft.width}")
            assertEquals(px(700).toDouble() / px(780), draft.width.toDouble() / draft.height, 0.01)
            val sharp = (1..MAX_TICKS).firstNotNullOf { session.tick(forceImage = true).image!!.takeIf { it.width == px(700) } }
            assertEquals(px(700) to px(780), sharp.width to sharp.height)

            assertTrue(session.resize(ScreenSize.Dp(500, 780).applyTo(base), 500, 780, draft = true), "세션이 크기 바꾸기를 거절했다")
            session.touch("press", 10, 10)
            val pressed = session.tick(forceImage = true).image!!
            assertEquals(px(500) to px(780), pressed.width to pressed.height)
            session.touch("release", 10, 10)
            session.settle()
            val look = session.look()
            assertEquals(px(500) to px(780), look.out.width to look.out.height)
            assertEquals(2, columns(look.tree))
        } finally {
            session.close()
        }
    }

    @Test fun `창 크기 클래스를 읽는 프리뷰는 그 사실을 첫 그림에 싣고 그렇지 않은 프리뷰는 싣지 않는다`() = runBlocking {
        val scaffold = engine.open(preview("com.example.pearl.feature.pearl.AdaptiveScaffoldPreviewsKt.AdaptiveScaffoldPearlPreview", "ResizeScaffold"), interactive = true, ownLoader = false)
        try {
            assertTrue(scaffold.opened.ok, scaffold.opened.message?.text)
            assertTrue(scaffold.opened.windowSized, "두 칸 틀 프리뷰가 창 크기를 읽는다고 알리지 않았다")
        } finally {
            scaffold.close()
        }
        val list = engine.open(preview("com.example.pearl.feature.pearl.PearlPreviewsKt.PearlListPreview", "ResizePlain"), interactive = true, ownLoader = false)
        try {
            assertTrue(!list.opened.windowSized, "목록 프리뷰가 창 크기를 읽는다고 알렸다")
        } finally {
            list.close()
        }
    }

    companion object {
        private const val MAX_TICKS = 240
        private const val SCROLL_STEPS = 3
        private const val SCROLL_PX = 600f

        @JvmStatic fun available() = PearlFixture.available()
    }
}
