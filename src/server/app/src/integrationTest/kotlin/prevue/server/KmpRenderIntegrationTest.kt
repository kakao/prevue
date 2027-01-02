package prevue.server

import prevue.domain.model.ShowResult
import prevue.json.Json
import prevue.outbound.source.sourceRoot
import prevue.outbound.source.sourceFingerprint
import prevue.outbound.source.watchRoot
import prevue.outbound.bindings.SystemClocks
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.MethodOrderer
import org.junit.jupiter.api.Order
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.TestMethodOrder
import org.junit.jupiter.api.condition.EnabledIf
import prevue.application.service.Workspace
import prevue.outbound.compile.HotCompiler
import prevue.outbound.dump.ClasspathSpec
import prevue.outbound.render.ApkWithAssets
import prevue.outbound.render.RenderEngine
import prevue.outbound.source.SourcePreviewRepository
import prevue.domain.model.CardResult
import prevue.domain.model.FileMatch
import prevue.domain.model.ModuleInfo
import prevue.domain.model.Pointed
import prevue.domain.model.ReloadResult
import prevue.domain.policy.StaleReasons
import prevue.domain.model.ModuleGraph
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.TestGraph
import prevue.inbound.http.bindings.PrevueCheckout
import prevue.inbound.http.bindings.TargetRepo
import prevue.server.fake.TestPorts
import prevue.server.fake.testGraph
import prevue.server.fake.realDispatchers
import prevue.outbound.store.InMemoryWorkspaceStore

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation::class)
@EnabledIf("prevue.server.KmpRenderIntegrationTest#available")
class KmpRenderIntegrationTest {
    private val out = Files.createTempDirectory("prevue-kmp").toFile()
    private val copies = File(out, "src").canonicalFile
    private lateinit var engine: RenderEngine
    private lateinit var uc: TestGraph
    private lateinit var ws: Workspace
    private lateinit var compiler: HotCompiler
    private lateinit var resourceApk: Pair<File, File>
    private lateinit var app: ClasspathSpec
    private val konan = File(out, "konan").apply { mkdirs() }
    private val noKonan = mapOf("KONAN_DATA_DIR" to konan.path)
    private val configureOnDemand = noKonan + ("GRADLE_OPTS" to "-Dorg.gradle.configureondemand=true")
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    @BeforeAll fun up() {
        app = appDump(configureOnDemand)
        val home = app.dependency(":feature:pearl")
        val (spec, onApp) = ClasspathSpec.forRender(home, app, File(out, "overlay"))
        assertTrue(onApp, "앱 덤프가 :feature:pearl를 담지 않는다")
        val original = File(spec.resourceApkPath)
        resourceApk = original to ApkWithAssets.of(original, spec.assetsDirs.map(::File), File(out, "apk"))
        engine = RenderEngine(SystemClocks.monotonic, spec, PearlFixture.layoutlib()!!, out, realDispatchers, resourceApk.second)
        compiler = PearlFixture.hotCompiler(home, File(out, "overlay"))
        val module = ModuleInfo(home.repoRoot.absolutePath, home.project, home.variant, home.kotlinModuleName, spec.borrowedFrom, null)
        ws = Workspace(module, SystemClocks.wall, ModuleGraph.single(home.project, home.sourceRoots.map(File::sourceRoot), emptyList()), listOf(copies.watchRoot()), InMemoryWorkspaceStore(), SystemClocks.monotonic)
        uc = testGraph(TestPorts(engine, engine, engine, compiler, SourcePreviewRepository(spec.classPath), home.repoRoot, realDispatchers), ws, scope,
            PrevueCheckout(File(out, "viewer")), TargetRepo(out))
    }

    @AfterAll fun down() {
        scope.cancel()
        runCatching { runBlocking { engine.close() } }; runCatching { compiler.close() }
        out.deleteRecursively()
    }

    @Test @Order(1) fun `iOS 타깃이 있어도 덤프가 Kotlin Native를 받지 않는다`() {
        assertEquals(emptyList<String>(), konan.list().orEmpty().toList(), "덤프가 Kotlin/Native 자리에 받았다")
    }

    @Test @Order(2) fun `commonMain 보드가 멀티 프리뷰 · PreviewParameter까지 펼쳐 다 그려진다`() {
        assertBoard(PearlKmpFixture.board, PearlFixture.BOARD_CARDS)
    }

    @Test @Order(3) fun `Res 문자열 · 벡터는 리소스 APK 사본으로 읽고 그 노드가 commonMain 파일을 가리킨다`() {
        assertNotEquals(resourceApk.first, resourceApk.second, "앱 덤프에 composeResources 에셋이 없어 사본을 만들지 않았다")
        val list = ws.now.board!!.cards.first { it.spec.fqn.endsWith("PearlListPreview") }
        val tree = PearlFixture.tree((list.result as CardResult.Drawn).shot.out.tree!!.asFile())
        val files = tree.nodes.map { it.file }.toSet()
        assertTrue(files.containsAll(listOf("PearlScreen.kt", "DrinkCard.kt", "PearlButton.kt")), "트리의 파일 — $files")
    }

    @Test @Order(4) fun `다른 모듈 commonMain 노드를 가리키면 그 commonMain 파일로 풀고 selection이 가리킨 카드를 싣는다`() {
        val list = ws.now.board!!.cards.first { it.spec.fqn.endsWith("PearlListPreview") }
        val shot = (list.result as CardResult.Drawn).shot.out
        val node = PearlFixture.tree(shot.tree!!.asFile()).nodes.first { it.file == "DrinkCard.kt" && it.right > it.left && it.bottom > it.top }
        runBlocking { uc.sourceFiles.sourceFiles() }
        val match = uc.catalog.resolveFile(node.file)
        val path = (match as? FileMatch.Path)?.path ?: fail("${node.file}를 풀지 못했다 — $match")
        val expected = File(PearlKmpFixture.dir, "core/ui/src/commonMain/kotlin/com/example/pearl/core/ui/DrinkCard.kt")
        assertEquals(expected.canonicalPath, File(path).canonicalPath)
        val sel = runBlocking { uc.live.select(path, node.line, Pointed(node.name, listOf(node.name), node.sameBox, list.spec.previewId), "test") }
        assertEquals(list.spec, sel.preview, "가리킨 카드가 아닌 프리뷰를 실었다")
        assertEquals(shot.image!!.absolutePath, sel.image, "가리킨 카드가 아닌 그림을 실었다")
    }

    @Test @Order(5) fun `옛 JetBrains @Preview도 직접 단 것과 멀티 프리뷰를 그린다`() {
        for (file in listOf(PearlKmpFixture.legacy, PearlKmpFixture.expectActual)) {
            val output = app.layout.prepared.single { file.canonicalPath in it.sources }
            assertTrue(output.current())
            assertEquals(file.sourceFingerprint(), output.sources.getValue(file.canonicalPath))
        }
        assertBoard(PearlKmpFixture.legacy, PearlKmpFixture.LEGACY_CARDS)
    }

    @Test @Order(6) fun `common 파일을 저장하면 Gradle 없이 컴파일해 다시 그린다`() {
        val file = PearlKmpFixture.copy(PearlKmpFixture.filter, copies)
        open(file)
        file.writeText(file.readText().replaceFirst("horizontalArrangement = Arrangement.spacedBy(8.dp)", "horizontalArrangement = Arrangement.spacedBy(10.dp)")
            .also { assertNotEquals(file.readText(), it, "${file.name}에 바꿀 자리가 없다") })
        val r = runBlocking { uc.hotReload.applySave(listOf(file.path), "test") }
        assertTrue(r is ReloadResult.Rendered && r.result.ok && r.result.shot.compile != null, "컴파일해 그리지 않았다 — $r")
    }

    @Test @Order(7) fun `expect actual 파일을 저장하면 컴파일하지 않고 Gradle 빌드 필요로 멈춘다`() {
        val file = PearlKmpFixture.copy(PearlKmpFixture.expectActual, copies)
        val r = runBlocking { uc.hotReload.applySave(listOf(file.path), "test") }
        assertTrue(r is ReloadResult.NeedsGradleBuild, "멈추지 않았다 — $r")
        assertEquals(listOf(file.absolutePath), ws.now.stale[StaleReasons.EXPECT_ACTUAL]?.files)
    }

    @Test @Order(8) fun `Android 타깃이 없는 모듈은 warmup이 이유를 말하고 멈춘다`() {
        val json = PearlFixture.warmupJson(PearlKmpFixture.noAndroid, env = noKonan)
        val response = Json.parse(json) as Map<*, *>
        assertEquals(false, response["ok"], json)
        val error = response["error"]
        assertTrue(error is String && "no Android target" in error, json)
        assertEquals(emptyList<String>(), konan.list().orEmpty().toList(), "Android 타깃 없는 모듈 덤프가 Kotlin/Native 자리에 받았다")
    }

    @Test @Order(9) fun `KMP 모듈 파일로 warmup하면 그 모듈을 담은 앱 덤프를 뜬다`() {
        for (variant in listOf(null, "debug")) {
            val json = PearlFixture.warmupJson(PearlKmpFixture.board, variant = variant, env = noKonan)
            val response = Json.parse(json) as Map<*, *>
            assertEquals(true, response["ok"], "$variant — $json")
            assertEquals(":app", response["module"])
            val next = response["nextCall"] as Map<*, *>
            assertEquals("start", next["tool"])
            assertEquals(PearlKmpFixture.board.absolutePath, (next["arguments"] as Map<*, *>)["show"])
        }
    }

    @Test @Order(10) fun `넓은 정적 프리뷰는 첫 프레임부터 창 폭을 읽어 그 폭의 열 수로 그린다`() {
        assertBoard(PearlKmpFixture.adaptive, 2)
        val wide = ws.now.board!!.cards.first { it.spec.fqn.endsWith("AdaptivePearlWidePreview") }
        val cards = PearlFixture.tree((wide.result as CardResult.Drawn).shot.out.tree!!.asFile()).cards
        assertEquals((1280 - 48) / 220, cards.count { it.top == cards.first().top }, "1280dp 첫 줄의 카드 수")
    }

    @Test @Order(11) fun `included build 안 KMP 모듈의 설정과 빌드 파일과 commonMain을 감시한다`() {
        val files = app.buildFiles.map { it.canonicalFile }
        assertTrue(File(PearlKmpFixture.dir, "components/settings.gradle.kts").canonicalFile in files)
        assertTrue(File(PearlKmpFixture.dir, "components/ui/swatch/build.gradle.kts").canonicalFile in files)
        val roots = app.dependency(PearlKmpFixture.INCLUDED).sourceRoots
        assertTrue(PearlKmpFixture.includedCommon.canonicalFile in roots.map { it.canonicalFile }, "${PearlKmpFixture.INCLUDED} 감시 루트 — $roots")
    }

    @Test @Order(12) fun `configure-on-demand를 켜든 끄든 앱 덤프가 닿는 KMP 모듈 컴파일 클래스패스를 모두 싣는다`() {
        val reached = setOf(":core:model", ":core:designsystem", ":core:ui", ":feature:pearl", ":feature:search")
        assertEquals(reached, app.moduleCompileClassPaths.keys, "configure-on-demand 켬")
        assertEquals(reached, appDump(noKonan).moduleCompileClassPaths.keys, "configure-on-demand 끔")
    }

    private fun appDump(env: Map<String, String>): ClasspathSpec {
        val json = PearlFixture.warmupJson(PearlKmpFixture.app, variant = "debug", env = env)
        return PearlFixture.dumpOf(json)
    }

    private fun open(file: File) {
        val r = runBlocking { uc.tabs.openPreview(file.path, null, emptyMap(), "test") } as ShowResult
        assertTrue(r.ok, r.shot.out.message?.text)
        ws.awaitBoardFilled(timeoutMs = 120_000)
    }

    private fun assertBoard(file: File, cards: Int) {
        open(file)
        val board = ws.now.board!!.cards
        assertEquals(cards, board.size, "${file.name}의 카드 수")
        val failed = board.filterNot { (it.result as? CardResult.Drawn)?.shot?.ok == true }
        assertTrue(failed.isEmpty(), "${file.name}에서 못 그린 카드 — ${failed.map { "${it.spec.fqn}: ${(it.result as? CardResult.Drawn)?.shot?.out?.message?.text ?: it.result}" }}")
    }

    companion object {
        @JvmStatic fun available() = PearlKmpFixture.available()
    }
}
