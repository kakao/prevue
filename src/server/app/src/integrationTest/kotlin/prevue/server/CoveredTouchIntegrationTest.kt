package prevue.server

import java.io.File
import java.nio.file.Files
import javax.imageio.ImageIO
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.condition.EnabledIf
import prevue.application.domain.model.Miss
import prevue.application.domain.model.ModuleGraph
import prevue.application.domain.model.ModuleInfo
import prevue.application.domain.model.ScrollResult
import prevue.application.domain.model.SeenItem
import prevue.application.domain.model.TouchResult
import prevue.application.service.Workspace
import prevue.infrastructure.bindings.PrevueCheckout
import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.bindings.TargetRepo
import prevue.infrastructure.compile.HotCompiler
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.render.RenderEngine
import prevue.infrastructure.source.SourcePreviewRepository
import prevue.infrastructure.source.sourceRoot
import prevue.infrastructure.source.watchRoot
import prevue.infrastructure.store.InMemoryWorkspaceStore
import prevue.server.fake.TestGraph
import prevue.server.fake.TestPorts
import prevue.server.fake.realDispatchers
import prevue.server.fake.testGraph
import prevue.server.fake.testWatcher

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@EnabledIf("prevue.server.CoveredTouchIntegrationTest#available")
class CoveredTouchIntegrationTest {
    private val out = Files.createTempDirectory("prevue-covered").toFile()
    private lateinit var engine: RenderEngine
    private lateinit var compiler: HotCompiler
    private lateinit var uc: TestGraph
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    @BeforeAll fun up() {
        val (home, app) = PearlFixture.warmup()
        val (spec, onApp) = ClasspathSpec.forRender(home, app, File(out, "overlay"))
        assertTrue(onApp, "앱 덤프가 :feature:pearl를 담지 않는다")
        engine = RenderEngine(SystemClocks.monotonic, spec, PearlFixture.layoutlib()!!, out, realDispatchers)
        compiler = PearlFixture.hotCompiler(home, File(out, "overlay"))
        val module = ModuleInfo(home.repoRoot.absolutePath, home.project, home.variant, home.kotlinModuleName, spec.borrowedFrom, null)
        val watched = listOf(File(out, "app").canonicalFile.apply { mkdirs() })
        val ws = Workspace(module, SystemClocks.wall, ModuleGraph.single(home.project, home.sourceRoots.map(File::sourceRoot), emptyList()), watched.map(File::watchRoot), InMemoryWorkspaceStore(), SystemClocks.monotonic)
        uc = testGraph(TestPorts(engine, engine, compiler, SourcePreviewRepository(spec.classPath), home.repoRoot,
            realDispatchers, client = testWatcher(watched)), ws, scope, PrevueCheckout(PearlFixture.viewer!!), TargetRepo(out))
    }

    @AfterAll fun down() {
        scope.cancel()
        runCatching { runBlocking { engine.close() } }; runCatching { compiler.close() }
        out.deleteRecursively()
    }

    private fun open(preview: String) {
        val shown = runBlocking { uc.tabs.openPreview("com.example.pearl.feature.pearl.$preview", null, emptyMap(), "test") }
        assertTrue(shown.ok, shown.shot.out.message?.text)
    }

    private fun line(file: String, marker: String): String {
        val lines = File(PearlFixture.board!!.parentFile, file).readLines()
        return "$file:" + (lines.indexOfFirst { marker in it }.also { check(it >= 0) { "$file 에 '$marker' 줄이 없다" } } + 1)
    }

    private fun touch(at: String): TouchResult = runBlocking { uc.live.touchAt(at, "tap", "test", settle = true) }

    private fun pressed(at: String): TouchResult.Settled {
        val touched = touch(at) as? TouchResult.Settled ?: error("$at 을 누르지 못했다")
        assertTrue(touched.result.ok, touched.result.shot.out.message?.text)
        assertEquals(emptyList<String>(), touched.result.shot.out.warnings)
        return touched
    }

    private fun edgeLuma(touched: TouchResult.Settled): Int {
        runBlocking { engine.awaitWrites() }
        val chip = touched.aim!!.node
        val argb = ImageIO.read(touched.result.shot.out.image!!.asFile()).getRGB(chip.left + 2, (chip.top + chip.bottom) / 2)
        return ((argb shr 16 and 0xff) + (argb shr 8 and 0xff) + (argb and 0xff)) / 3
    }

    private fun covered(at: String) = (touch(at) as TouchResult.Missed).miss as Miss.Covered

    private fun seen(text: String): SeenItem? =
        (runBlocking { uc.live.scroll(0.0, horizontal = false, at = null, by = "test", until = text) } as ScrollResult.Settled).found

    @Test fun `하단 바에 덮인 칸을 겨냥하면 누르지 않고 덮은 버튼을 알리며 굴려 드러내면 눌린다`() {
        open("PearlPreviewsKt.DrinkDetailPreview")
        val chips = line("DrinkDetailScreen.kt", "sweetness.forEachIndexed")
        val add = line("DrinkDetailScreen.kt", "PearlButton(stringResource(R.string.pearl_add")
        for (nth in listOf(1, 5)) {
            val by = covered("$chips#$nth").by!!
            assertEquals(add to "PearlButton", by.at to by.name)
        }
        assertTrue(seen("Bag, 2 drinks") != null, "덮은 버튼이 눌렸다")
        val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
        assertTrue(scrolled.moved, "당도 칸까지 굴리지 못했다")
        assertTrue(edgeLuma(pressed("$chips#1")) < DARK, "고른 칸이 어두워지지 않았다")
        assertTrue(edgeLuma(pressed("$chips#5")) < DARK, "당도가 바뀌지 않았다")
        assertTrue(seen("Bag, 2 drinks") != null, "당도 칸 대신 담기가 눌렸다")
    }

    @Test fun `터치를 통과시키는 층과 바깥이 받는 글자는 누르고 터치를 가로채는 층은 덮은 것으로 본다`() {
        open("CoveredTouchPreviewsKt.CoveredTouchPreview")
        val file = "CoveredTouchPreviews.kt"
        pressed(line(file, "Text(\"tinted"))
        assertTrue(seen("tinted 1") != null, "반투명 층 아래 글자가 눌리지 않았다")
        pressed(line(file, "Text(\"label"))
        assertTrue(seen("label 1") != null, "글자를 담은 상자가 눌리지 않았다")
        assertEquals(line(file, "Text(\"above"), covered(line(file, "Text(\"below")).by?.at)
        pressed(line(file, "Text(\"above"))
        assertTrue(seen("above 1") != null && seen("below 0") != null, "위 글자만 눌려야 한다")
    }

    @Test fun `팝업이 받는 자리는 누르고 덮였는지 모른다고 경고한다`() {
        open("CoveredTouchPreviewsKt.CoveredByPopupPreview")
        val file = "CoveredTouchPreviews.kt"
        assertEquals(true, pressed(line(file, "Text(\"clear")).result.settled)
        for (marker in listOf("Text(\"under", "Text(\"popup\"")) {
            val touched = touch(line(file, marker)) as TouchResult.Settled
            assertEquals(true, touched.result.settled, marker)
            assertTrue(touched.result.shot.out.warnings.single().contains("다른 창"), "$marker: ${touched.result.shot.out.warnings}")
        }
    }

    companion object {
        private const val DARK = 100

        @JvmStatic fun available(): Boolean = PearlFixture.available()
    }
}
