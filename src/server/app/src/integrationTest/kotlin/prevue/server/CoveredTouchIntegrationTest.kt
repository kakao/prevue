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
import prevue.domain.model.ActionOutcome
import prevue.domain.model.InputDelivery
import prevue.domain.model.Miss
import prevue.domain.model.RenderFact
import prevue.domain.policy.ActionPolicy
import prevue.domain.model.ModuleGraph
import prevue.domain.model.ModuleInfo
import prevue.domain.model.ScrollResult
import prevue.domain.model.SeenItem
import prevue.domain.model.TouchResult
import prevue.domain.model.TypeResult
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
        uc = testGraph(TestPorts(engine, engine, engine, compiler, SourcePreviewRepository(spec.classPath), home.repoRoot,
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
        assertEquals(ActionOutcome.SUCCEEDED, ActionPolicy.assess(touched).action)
        assertEquals(emptyList<String>(), touched.result.shot.out.warnings)
        return touched
    }

    private fun edgeLuma(touched: TouchResult.Settled): Int {
        runBlocking { engine.awaitWrites() }
        val chip = touched.aim!!.node
        val argb = ImageIO.read(touched.result.shot.out.image!!.asFile()).getRGB(chip.left + 2, (chip.top + chip.bottom) / 2)
        return ((argb shr 16 and 0xff) + (argb shr 8 and 0xff) + (argb and 0xff)) / 3
    }

    private fun covered(at: String): Miss.Covered {
        val result = touch(at) as TouchResult.Missed
        val assessment = ActionPolicy.assess(result)
        assertEquals(InputDelivery.NOT_SENT, assessment.delivery)
        assertEquals(false, assessment.ok)
        assertEquals(RenderFact.UNKNOWN, assessment.render.overall.rendered)
        return result.miss as Miss.Covered
    }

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

    private val popups = "CoveredTouchPreviews.kt"

    @Test fun `팝업이 덮은 글자를 겨냥하면 누르지 않고 팝업 안의 글자를 알린다`() {
        open("CoveredTouchPreviewsKt.CoveredByPopupPreview")
        assertEquals(true, pressed(line(popups, "Text(\"clear")).result.settled)
        assertEquals(line(popups, "Text(\"popup\""), covered(line(popups, "Text(\"under")).by?.at)
        assertTrue(seen("clear 1 popup 0") != null, "덮은 팝업이 눌렸다")
        assertEquals(true, pressed(line(popups, "Text(\"popup\"")).result.settled)
        assertTrue(seen("clear 1 popup 1") != null && seen("under 0") != null, "팝업의 글자가 눌리지 않았다")
    }

    @Test fun `화면 아래에 뜬 팝업의 글자를 겨냥하면 그 글자가 눌린다`() {
        open("CoveredTouchPreviewsKt.PlacedPopupPreview")
        assertEquals(line(popups, "Text(\"placed\""), covered(line(popups, "Text(\"lower")).by?.at)
        val node = pressed(line(popups, "Text(\"placed\"")).aim!!.node
        assertTrue(node.left > 0 && node.top > 0, "팝업의 글자가 창 안 좌표로 실렸다: $node")
        assertTrue(seen("upper 0 placed 1") != null, "팝업의 글자가 눌리지 않았다")
    }

    @Test fun `누를 것이 없는 팝업이 덮어도 누르지 않는다`() {
        open("CoveredTouchPreviewsKt.HintPopupPreview")
        assertEquals(line(popups, "Text(\"hint\""), covered(line(popups, "Text(\"beneath")).by?.at)
    }

    @Test fun `다이얼로그 바깥의 글자는 누르지 않고 다이얼로그 안의 버튼은 누른다`() {
        open("CoveredTouchPreviewsKt.CoveredByDialogPreview")
        val by = covered(line(popups, "Text(\"outside")).by!!
        assertEquals(null to "AlertDialog", by.at to by.name)
        assertTrue(by.bounds[2] > by.bounds[0] && by.bounds[1] > 0, "다이얼로그의 상자가 아니다: ${by.bounds}")
        assertTrue(seen("outside 0 confirmed 0 open true") != null, "다이얼로그가 닫혔다")
        pressed(line(popups, "TextButton("))
        assertTrue(seen("outside 0 confirmed 1 open true") != null, "다이얼로그의 버튼이 눌리지 않았다")
    }

    @Test fun `메뉴를 연 상자 밖으로 나온 항목도 겨냥하면 눌린다`() {
        open("CoveredTouchPreviewsKt.CoveredByMenuPreview")
        assertTrue(covered(line(popups, "Text(\"far")).by != null, "메뉴가 덮은 것으로 나오지 않았다")
        pressed(line(popups, "Text(\"second"))
        assertTrue(seen("picked 2 open true") != null, "둘째 항목이 눌리지 않았다")
    }

    private fun scroll(amount: Double = 1.0, at: String? = null, until: String? = null) =
        runBlocking { uc.live.scroll(amount, horizontal = false, at = at, by = "test", until = until) }

    private fun texts(items: List<SeenItem>) = items.mapNotNull { it.semantics?.text }

    @Test fun `떠 있는 창의 글자를 찾고 그 상자는 소스 줄로 찾은 상자와 같다`() {
        for ((preview, text, marker) in listOf(
            Triple("CoveredByDialogPreview", "dialog body", "Text(\"dialog body"), Triple("PlacedPopupPreview", "placed", "Text(\"placed\""),
            Triple("HintPopupPreview", "hint", "Text(\"hint\""),
        )) {
            open("CoveredTouchPreviewsKt.$preview")
            val found = seen(text)!!
            assertEquals(text, found.semantics?.text)
            assertEquals(line(popups, marker) to seen(line(popups, marker))!!.box, found.at to found.box, preview)
        }
        open("CoveredTouchPreviewsKt.CoveredByMenuPreview")
        val (left, top, right, bottom) = seen("second")!!.box!!
        val label = seen(line(popups, "Text(\"second"))!!.box!!
        assertTrue(label[0] >= left && label[1] >= top && label[2] <= right && label[3] <= bottom, "메뉴 항목의 상자가 그 글자를 담지 않는다")
    }

    private val lists = "PopupScrollPreviews.kt"

    @Test fun `다이얼로그가 떠 있으면 그 안의 목록을 굴려 찾고 뒤 목록은 움직이지 않는다`() {
        open("PopupScrollPreviewsKt.ListInDialogPreview")
        val sought = scroll(10.0, until = "city 17") as ScrollResult.Settled
        assertEquals("city 17" to 17, sought.found?.semantics?.text to sought.found?.index)
        assertTrue(sought.found!!.box!!.let { it[0] > 0 && it[1] > 0 && it[3] <= sought.container!!.box[3] }, "${sought.found}")
        assertEquals("city 5", sought.passed.first().semantics?.text)
        assertTrue(sought.appeared.isNotEmpty() && sought.appeared.all { it.semantics?.text == "city ${it.index}" }, "뒤 화면의 글자가 섞였다: ${sought.appeared}")
        assertEquals(0, seen("back 0")!!.box!![1])
        val missed = (scroll(at = line(lists, "LazyColumn(Modifier.fillMaxSize()")) as ScrollResult.Missed).miss as Miss.Behind
        assertEquals(line(lists, "LazyColumn(Modifier.fillMaxWidth()"), missed.by?.at)
        assertEquals(0, seen("back 0")!!.box!![1])
    }

    @Test fun `창 안의 목록에서 글자로 찾은 항목은 목록 전체 순번의 줄을 싣고 그 줄로 누르거나 굴려 찾는다`() {
        val town = line(lists, "Text(\"town")
        for (preview in listOf("PickInDialogPreview", "PickInWrappedDialogPreview", "PickInPopupPreview")) {
            open("PopupScrollPreviewsKt.$preview")
            assertEquals("$town#3" to 2, seen("town 2")?.let { it.at to it.index }, preview)
            pressed("$town#3")
            assertTrue(seen("picked 2") != null, "$preview 의 셋째 항목이 눌리지 않았다")
            val sought = scroll(10.0, until = "$town#25") as ScrollResult.Settled
            assertEquals("$town#25" to 24, sought.found?.let { it.at to it.index }, preview)
            pressed("$town#25")
            assertTrue(seen("picked 24") != null, "$preview 의 굴려 찾은 항목이 눌리지 않았다")
            assertEquals(0, seen("back 0")!!.box!![1])
        }
    }

    @Test fun `열린 메뉴의 아래쪽 항목을 굴려 찾고 뒤 목록은 움직이지 않는다`() {
        open("PopupScrollPreviewsKt.LongMenuPreview")
        val sought = scroll(10.0, until = "choice 22") as ScrollResult.Settled
        assertTrue(sought.moved && sought.found?.semantics?.text == "choice 22", "$sought")
        assertEquals(0, seen("back 0")!!.box!![1])
    }

    @Test fun `목록 위에 뜬 알림은 뒤 칸의 글자에 섞이지 않고 가운데를 덮지 않으면 목록이 굴러간다`() {
        open("PopupScrollPreviewsKt.NoticeOverListPreview")
        assertEquals("notice", seen("notice")?.semantics?.text)
        val scrolled = scroll() as ScrollResult.Settled
        assertTrue(scrolled.moved && "back 0" in scrolled.disappeared.map { it.semantics?.text }, "${scrolled.disappeared}")
        assertTrue(texts(scrolled.appeared).all { it.startsWith("back") }, "${scrolled.appeared}")
    }

    private val fields = "PopupTypePreviews.kt"

    private fun type(text: String): TypeResult = runBlocking { uc.live.type(text, "test") }

    private fun typed(text: String) = assertEquals(ActionOutcome.SUCCEEDED, ActionPolicy.assess(type(text)).action, "'$text' 를 넣지 못했다")

    @Test fun `다이얼로그 안의 필드를 누르면 그 필드에 글자가 들어가고 뒤 필드는 그대로다`() {
        open("PopupTypePreviewsKt.FieldsInDialogPreview")
        pressed(line(fields, "BasicTextField(back"))
        typed("뒤")
        pressed(line(fields, "Text(\"back"))
        pressed(line(fields, "BasicTextField(name"))
        typed("이름")
        pressed(line(fields, "BasicTextField(memo"))
        typed("메모")
        assertTrue(seen("back <뒤> name <이름> memo <메모>") != null, "누른 필드에만 들어가지 않았다")
    }

    @Test fun `다이얼로그 안의 필드를 누르지 않으면 뒤 필드에 넣지 않고 다이얼로그를 닫으면 다시 뒤 필드에 넣는다`() {
        open("PopupTypePreviewsKt.FieldsInDialogPreview")
        pressed(line(fields, "BasicTextField(back"))
        pressed(line(fields, "Text(\"back"))
        assertTrue(type("샌 글자") is TypeResult.NoField, "다이얼로그가 떠 있는데 글자를 넣었다")
        assertTrue(seen("back <> name <> memo <>") != null, "뒤 필드가 바뀌었다")
        pressed(line(fields, "Text(\"close"))
        typed("뒤")
        assertTrue(seen("back <뒤> name <> memo <>") != null, "다이얼로그를 닫은 뒤 뒤 필드에 들어가지 않았다")
    }

    @Test fun `키 입력을 받지 않는 추천 목록이 떠 있으면 누른 필드에 이어서 글자를 넣는다`() {
        open("PopupTypePreviewsKt.SuggestionsUnderFieldPreview")
        pressed(line(fields, "BasicTextField(city"))
        typed("서")
        assertTrue(seen("suggestion for 서") != null, "추천 목록이 뜨지 않았다")
        typed("울")
        assertTrue(seen("city <서울>") != null, "추천 목록이 뜬 뒤 필드에 들어가지 않았다")
    }

    companion object {
        private const val DARK = 100

        @JvmStatic fun available(): Boolean = PearlFixture.available()
    }
}
