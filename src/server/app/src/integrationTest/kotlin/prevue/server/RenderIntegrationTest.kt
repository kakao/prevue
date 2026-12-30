package prevue.server

import prevue.server.fake.testWatcher
import prevue.infrastructure.source.sourceRoot
import prevue.infrastructure.source.watchRoot
import prevue.infrastructure.bindings.SystemClocks
import prevue.application.service.Workspace
import prevue.infrastructure.bindings.EntryPoints
import prevue.infrastructure.bindings.PrevueCheckout
import prevue.infrastructure.render.toBitmap
import java.io.File
import java.lang.management.ManagementFactory
import java.lang.ref.WeakReference
import java.nio.file.Files
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.count
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import javax.imageio.ImageIO
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.MethodOrderer
import org.junit.jupiter.api.Order
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.TestMethodOrder
import org.junit.jupiter.api.condition.EnabledIf
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.render.RenderEngine
import prevue.infrastructure.render.RendererSurfaces
import prevue.infrastructure.render.ResourceOverlay
import prevue.domain.model.ResourceKey
import prevue.domain.model.ResourceLookup
import prevue.infrastructure.source.SourcePreviewRepository
import prevue.domain.model.DeviceInsetInputs
import prevue.domain.model.CardResult
import prevue.domain.model.DeviceModel
import prevue.domain.model.DeviceOrientation
import prevue.domain.model.FocusResult
import prevue.domain.model.ModuleGraph
import prevue.domain.model.PreviewSpec
import prevue.domain.model.SystemUi
import prevue.domain.model.SystemBars
import prevue.domain.model.systemBars
import prevue.domain.model.Semantics
import prevue.domain.model.ModuleInfo
import prevue.domain.model.FailureKind
import prevue.infrastructure.compile.HotCompiler
import prevue.infrastructure.render.ViewInfoJson
import prevue.infrastructure.render.ComposeNode
import prevue.infrastructure.json.Json
import prevue.infrastructure.store.InMemoryWorkspaceStore
import prevue.domain.model.ViewNode
import prevue.domain.model.ScreenSize
import prevue.domain.model.ScrollResult
import prevue.domain.model.TouchResult
import prevue.domain.policy.NodeTarget
import prevue.domain.policy.ScrollReport
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.awaitState
import prevue.server.fake.awaitUntil
import prevue.server.fake.awaitValue
import prevue.server.fake.eventually
import prevue.server.fake.TestGraph
import prevue.server.fake.awaitSettled
import prevue.server.fake.frames
import prevue.server.fake.screen
import prevue.infrastructure.bindings.EntryHooks
import prevue.infrastructure.bindings.TargetRepo
import prevue.server.fake.TestPorts
import prevue.server.fake.testGraph
import prevue.server.fake.realDispatchers

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation::class)
@EnabledIf("prevue.server.RenderIntegrationTest#available")
class RenderIntegrationTest {
    private val out = Files.createTempDirectory("prevue-slow").toFile()
    private lateinit var engine: RenderEngine
    private lateinit var renderSpec: ClasspathSpec
    private lateinit var uc: TestGraph
    private lateinit var ws: Workspace
    private lateinit var repo: File
    private lateinit var compiler: HotCompiler
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val appRoot = File(out, "app").canonicalFile
    private lateinit var appFile: File
    private lateinit var screenFile: File
    private val logs = java.util.concurrent.CopyOnWriteArrayList<String>()
    private val overlay by lazy { ResourceOverlay.install(engine.renderer) ?: error("렌더러의 리소스 저장소를 감싸지 못했다") }

    @BeforeAll fun up() {
        val (home, app) = PearlFixture.warmup()
        repo = home.repoRoot
        val (spec, onApp) = ClasspathSpec.forRender(home, app, File(out, "overlay"))
        assertTrue(onApp, "앱 덤프가 :feature:pearl를 담지 않는다")
        renderSpec = spec
        engine = RenderEngine(SystemClocks.monotonic, spec, PearlFixture.layoutlib()!!, out, realDispatchers)
        compiler = PearlFixture.hotCompiler(home, File(out, "overlay"))
        val module = ModuleInfo(home.repoRoot.absolutePath, home.project, home.variant, home.kotlinModuleName, spec.borrowedFrom, null)
        appFile = PearlFixture.appCopy(appRoot)
        screenFile = File(appFile.parentFile, "PearlScreen.kt")
        val watched = listOf(appRoot)
        ws = Workspace(module, SystemClocks.wall, ModuleGraph.single(home.project, home.sourceRoots.map(File::sourceRoot), emptyList()), watched.map(File::watchRoot).distinct(), InMemoryWorkspaceStore(), SystemClocks.monotonic)
        uc = testGraph(TestPorts(engine, engine, engine, compiler, SourcePreviewRepository(spec.classPath), home.repoRoot,
            realDispatchers, client = testWatcher(watched)), ws, scope, PrevueCheckout(PearlFixture.viewer!!), TargetRepo(out), EntryHooks(0, prevue.infrastructure.controller.http.RequestAccess { ex, _ -> ex }, log = { logs += it }))
        val opened = runBlocking { uc.tabs.openPreview(PearlFixture.board!!.path, null, emptyMap(), "test") }
        assertTrue(opened.ok, opened.shot.out.message?.text)
        ws.awaitBoardFilled(timeoutMs = 120_000)
    }

    @Test @Order(0) fun `고정한 렌더러와 pearl의 ui-tooling은 판이 짝이다`() {
        assertEquals(emptyList<String>(), RendererSurfaces.unopened(RendererSurfaces(engine.renderer).all()))
        val shown = ws.now.lastResult!!
        assertTrue(shown.ok, shown.toString())
        val placed = PearlFixture.tree(shown.tree!!.asFile()).nodes.filter { it.file.endsWith(".kt") && it.line > 0 }
        assertTrue(placed.isNotEmpty(), "Compose 트리에 파일:줄이 없다")
    }

    @Test @Order(32) fun `외부 빌드의 클래스 누락은 정상 산출물을 보존하고 새 렌더로 복구된다`() = runBlocking {
        awaitDirectEngine()
        val preview = ws.now.board?.focusCard?.spec ?: ws.now.current!!
        val initial = engine.show(preview).written()
        assertTrue(initial.ok, initial.message?.text)
        val image = initial.image!!.asFile()
        val tree = initial.tree!!.asFile()
        val beforeImage = image.readBytes()
        val beforeTree = tree.readBytes()
        engine.buildChanged()
        val missing = engine.show(preview.copy(fqn = "missing.DuringBuildKt.Preview"))
        missing.written()
        assertEquals(FailureKind.NOT_FOUND, missing.out.failure)
        assertTrue(beforeImage.contentEquals(image.readBytes()))
        assertTrue(beforeTree.contentEquals(tree.readBytes()))
        engine.buildChanged()
        val recovered = engine.show(preview).written()
        assertTrue(recovered.ok, recovered.message?.text)
        assertTrue(beforeImage.contentEquals(recovered.image!!.asFile().readBytes()))
        engine.codeChanged()
        val realFailure = engine.show(preview.copy(fqn = "missing.PermanentKt.Preview")).written()
        assertEquals(FailureKind.NOT_FOUND, realFailure.failure)
        assertFalse(image.exists())
        assertTrue(engine.show(preview).written().ok)
    }

    @Test @Order(33) fun `showSystemUi 프리뷰는 같은 크기에 상태바 · 내비바를 실제로 그리고 야간 uiMode 면 바를 어두운 테마로 그린다`() = runBlocking {
        awaitDirectEngine()
        val phone = ws.now.board!!.cards.first { it.spec.previewId == "PearlPhonePreview" }.spec
        val nightCard = try {
            assertTrue(uc.tabs.openPreview(File(PearlFixture.board!!.parentFile, "SystemUiPreviews.kt").path, null, emptyMap(), "test").ok)
            ws.awaitBoardFilled(timeoutMs = 120_000)
            ws.now.board!!.cards.single().spec
        } finally {
            assertTrue(uc.tabs.openPreview(PearlFixture.board!!.path, null, emptyMap(), "test").ok)
            ws.awaitBoardFilled(timeoutMs = 120_000)
        }
        awaitDirectEngine()
        assertTrue((nightCard.params["uiMode"]?.toIntOrNull() ?: 0) and 0x30 == 0x20 && nightCard.params["showSystemUi"] == "true", "야간 카드 spec ${nightCard.params}")
        val bars = engine.show(phone).written()
        val bare = engine.show(SystemUi.OFF.applyTo(phone).copy(previewId = "PearlPhonePreview@bare")).written()
        val night = engine.show(nightCard).written()
        assertTrue(bars.ok && bare.ok && night.ok, listOf(bars, bare, night).mapNotNull { it.message?.text }.joinToString())
        val (withBars, without) = ImageIO.read(bars.image!!.asFile()) to ImageIO.read(bare.image!!.asFile())
        assertEquals(without.width to without.height, withBars.width to withBars.height)
        val strip = withBars.height / 20
        val differs = (0 until strip).sumOf { y -> (0 until withBars.width).count { x -> withBars.getRGB(x, y) != without.getRGB(x, y) } }
        assertTrue(differs > withBars.width, "상태바 줄이 바 없는 그림과 같다 — 렌더러가 데코를 다시 껐다(${differs}px)")
        val dark = ImageIO.read(night.image!!.asFile())
        assertEquals(withBars.width to withBars.height, dark.width to dark.height)
        val body = (strip * 2 until withBars.height * 8 / 10).sumOf { y -> (0 until withBars.width).count { x -> withBars.getRGB(x, y) != dark.getRGB(x, y) } }
        assertEquals(0, body, "야간 카드의 앱 내용이 낮 카드와 다르다 — 바만 비교할 수 없다")
        val changed = (0 until strip).flatMap { y -> (0 until withBars.width).filter { x -> withBars.getRGB(x, y) != dark.getRGB(x, y) }.map { x -> x to y } }
        assertTrue(changed.size > withBars.width, "야간 카드의 상태바 줄이 낮 카드와 같다 — 바 테마가 야간을 따르지 않는다(${changed.size}px)")
        val (dayLuma, nightLuma) = changed.sumOf { (x, y) -> luma(withBars.getRGB(x, y)) } to changed.sumOf { (x, y) -> luma(dark.getRGB(x, y)) }
        assertTrue(nightLuma > dayLuma, "야간 카드의 상태바 아이콘이 낮 카드보다 어둡다 — 어두운 바 테마면 아이콘이 밝다(낮 $dayLuma · 야간 $nightLuma)")
    }

    private fun luma(argb: Int): Int = (299 * (argb shr 16 and 0xff) + 587 * (argb shr 8 and 0xff) + 114 * (argb and 0xff)) / 1000

    @Test @Order(34) fun `기기를 고르면 위쪽 안전 영역 머리가 그 기기의 출처 값만큼 밀린다 — 바 뷰가 숨는지는 InsetsIntegrationTest 가 본다`() = runBlocking {
        awaitDirectEngine()
        val phone = ws.now.board!!.cards.first { it.spec.previewId == "PearlPhonePreview" }.spec
        for (device in listOf(ScreenSize.Device(DeviceModel.GALAXY_S26), ScreenSize.Device(DeviceModel.IPHONE_17))) {
            val spec = device.applyTo(phone).copy(previewId = "PearlPhonePreview@${device.key}")
            val insets = (spec.systemBars as SystemBars.Shown).insets!!
            val out = engine.show(spec).written()
            assertTrue(out.ok, out.message?.text)
            val density = device.dpi / 160.0
            val row = PearlFixture.lineOf(screenFile, HEADER_ROW)
            val header = PearlFixture.tree(out.tree!!.asFile()).nodes.first { it.file == "PearlScreen.kt" && it.line == row }
            val expected = Math.round(insets.statusDp * density) + Math.round(HEADER_PADDING_DP * density)
            assertTrue(kotlin.math.abs(header.top - expected) <= 1, "${device.key} 머리 top ${header.top}px — 기대 ${expected}px")
        }
    }

    @Test @Order(35) fun `옆 인셋 자세의 미리 그린 그림과 켠 첫 그림은 정착한 그림과 같다`() {
        val file = File(PearlFixture.board!!.parentFile, "AdaptivePreviews.kt")
        val before = logs.size
        assertTrue(runBlocking { uc.tabs.openPreview(file.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 120_000)
        val index = ws.now.board!!.cards.indexOfFirst { it.spec.fqn.endsWith("AdaptivePearlPreview") }
        val cover = ScreenSize.Device(DeviceModel.IPHONE_DUO, folded = true)
        val turned = cover.copy(orientation = DeviceOrientation.LANDSCAPE_RIGHT)
        try {
            val first = runBlocking { uc.boards.focus(index, by = "test", size = cover) }
            assertTrue(first.result.ok, first.result.shot.out.message?.text)
            awaitUntil("${turned.key} 미리 그림 — ${uc.status.read().postures.keys}", 30_000, pollMs = 50) { uc.status.read().postures[turned]?.out?.ok == true }
            runBlocking { engine.awaitWrites() }
            val drawnAhead = ImageIO.read(uc.status.read().postures.getValue(turned).out.image!!.asFile())
            assertSettled(cover, first.result.shot.out)
            val next = runBlocking { uc.boards.focus(index, by = "test", size = turned) }
            assertTrue(next.result.ok, next.result.shot.out.message?.text)
            val settled = assertSettled(turned, next.result.shot.out)
            assertTrue(samePixels(settled, drawnAhead), "${turned.key} 미리 그린 그림이 정착한 그림과 다르다 — 인셋 전 배치에서 칸이 움직이는 중이다")
        } finally {
            runBlocking { uc.boards.exitInteractive(index, "test") }
        }
        assertEquals(emptyList<String>(), logs.drop(before).filter { it.startsWith("reload [${file.name}]") }, "고치지 않은 파일을 열었을 뿐인데 감시가 저장으로 봤다")
        assertAlive()
    }

    private fun assertSettled(device: ScreenSize.Device, opened: prevue.domain.model.RenderOutput): java.awt.image.BufferedImage {
        val side = DeviceInsetInputs.of(device).values.displayCutout
        assertTrue(side.left + side.right > 0, "${device.key} 에 옆 인셋이 없다 — 이 회귀를 잴 수 없다")
        assertTrue(opened.warnings.isEmpty(), "${device.key} 켠 첫 그림 경고: ${opened.warnings}")
        val first = opened
        val firstImage = ImageIO.read(first.image!!.asFile())
        val firstCards = PearlFixture.cards(first.tree!!.asFile()).map { it.sameBox }
        @Suppress("UNCHECKED_CAST")
        val roots = (Json.parse(first.tree!!.asFile().readText()) as Map<String, Any?>)["composeViewInfo"] as List<*>
        assertEquals(1, roots.size, "${device.key} 켠 첫 그림 트리의 컴포지션 루트가 ${roots.size}개 — 버린 컴포지션이 남았다")
        val settled = runBlocking { uc.live.renderAt(SETTLE_MS, "test") }
        assertTrue(settled.ok, settled.shot.out.message?.text)
        val out = settled.shot.out
        val image = ImageIO.read(out.image!!.asFile())
        assertTrue(samePixels(image, firstImage), "${device.key} 켠 첫 그림이 정착한 그림과 다르다 — 인셋 전 배치에서 칸이 움직이는 중이다")
        assertEquals(PearlFixture.cards(out.tree!!.asFile()).map { it.sameBox }, firstCards, "${device.key} 켠 첫 그림 트리의 카드 자리가 정착한 그림과 다르다")
        return image
    }

    @AfterAll fun down() {
        runCatching { runBlocking { app?.stop() } }
        scope.cancel()
        runCatching { runBlocking { engine.close() } }; runCatching { compiler.close() }
        out.deleteRecursively()
    }

    private fun cardCenter(on: FocusResult.On): Pair<Int, Int> {
        val output = on.result.shot.out
        val card = PearlFixture.visibleCards(output.tree!!.asFile()).maxBy { it.bottom }
        return (card.left + card.right) / 2 to (card.top + card.bottom) / 2
    }

    @Test @Order(1) fun `한 세대의 카드는 로더 하나를 같이 쓴다`() {
        assertEquals(PearlFixture.BOARD_CARDS, ws.now.board!!.cards.size, "보드 카드 수 — 멀티 프리뷰 · @PreviewParameter 펼치기가 바뀌었다")
        val outs = ws.now.board!!.cards.mapNotNull { (it.result as? CardResult.Drawn)?.shot?.out }
        assertEquals(PearlFixture.BOARD_CARDS, outs.size, "그린 카드가 ${outs.size}장")
        val fresh = outs.count { it.freshLoader }
        assertTrue(fresh <= 1, "로더를 새로 받은 카드가 $fresh/${outs.size}장")
        val ms = outs.map { it.taskMs + it.renderMs }
        val median = ms.sorted()[ms.size / 2]
        assertTrue(median * 5 < ms.max(), "짓기+그리기 중앙값 ${median}ms · 가장 긴 것 ${ms.max()}ms")
        val stages = listOf("buildMs", "treeMs", "writeQueueMs", "pngMs", "jsonMs", "pruneMs")
        val partial = outs.filterNot { it.phases.keys.containsAll(stages) }
        assertTrue(partial.isEmpty(), "단계가 빠진 카드 ${partial.size}장 — ${partial.firstOrNull()?.phases}")
    }

    @Test @Order(2) fun `세대를 바꾸면 라이브러리와 변환 결과만 다시 쓴다`() = runBlocking {
        awaitDirectEngine()
        val preview = ws.now.board!!.focusCard.spec
        val surfaces = RendererSurfaces(engine.renderer).opened()
        fun shared() = surfaces.sharedLoader.value.get(surfaces.manager.value) as ClassLoader
        assertTrue(engine.show(preview).out.ok)
        val before = shared()
        val name = preview.fqn.substringBeforeLast('.')
        val project = Class.forName(name, false, before)
        val library = Class.forName("androidx.compose.runtime.Composer", false, before)
        val hits = engine.cacheHits
        engine.codeChanged()
        assertTrue(engine.show(preview).out.ok)
        val after = shared()
        assertTrue(before !== after)
        assertTrue(project !== Class.forName(name, false, after))
        assertTrue(library === Class.forName("androidx.compose.runtime.Composer", false, after))
        assertTrue(engine.cacheHits > hits, "같은 클래스의 변환 결과를 다시 쓰지 않았다")
    }

    @Test @Order(3) fun `인터랙티브에서 끌면 그림이 바뀐다`() {
        val on = runBlocking { uc.boards.focus(0, by = "test") }
        assertTrue(on.result.ok, on.result.shot.out.message?.text)
        runBlocking { engine.awaitWrites() }
        val png = on.result.shot.out.image!!.asFile()
        val before = png.readBytes()
        val (x, y) = cardCenter(on)

        val now = runBlocking {
            uc.live.touch("press", x, y, "test", settle = false); delay(50)
            for (i in 1..8) { uc.live.touch("drag", x, y - i * 150, "test", settle = false); delay(50) }
            uc.live.touch("release", x, y - 8 * 150, "test", settle = false)
            uc.awaitSettled()
        }
        assertTrue(now.pending.out.ok, "정착한 그림이 없다")
        runBlocking { engine.awaitWrites() }
        assertFalse(before.contentEquals(runBlocking { now.pending.written() }.image!!.asFile().readBytes()), "끈 뒤에도 그림이 같다")
        runBlocking { uc.boards.exitInteractive(0, "test") }
    }

    @Test @Order(4) fun `인터랙티브에서 누른 리플은 단색이라 틱이 가볍다`() {
        val on = runBlocking { uc.boards.focus(0, by = "test") }
        assertTrue(on.result.ok, on.result.shot.out.message?.text)
        val before = engine.calmedRipples
        val (x, y) = cardCenter(on)
        val ms = runBlocking {
            uc.live.touch("press", x, y, "test", settle = false)
            delay(250)
            uc.live.touch("release", x, y, "test", settle = false)
            uc.awaitSettled()
            uc.frames.value.trace.mapNotNull { it["tickMs"] as Long? }
        }
        assertTrue(ms.size >= 12, "틱이 ${ms.size}번")
        assertTrue(engine.calmedRipples > before, "바꿔 끼운 리플이 없다 — 카드를 못 눌렀거나 리플 내부가 바뀌었다")
        assertTrue(ms.max() < 150, "누른 뒤 가장 긴 틱 ${ms.max()}ms — ${ms}")
        runBlocking { uc.boards.exitInteractive(0, "test") }
    }

    @Test @Order(4) fun `인터랙티브에서 목록 끝을 끌어도 늘어나지 않고 끈 채 그림이 그대로다`() {
        val on = runBlocking { uc.boards.focus(0, by = "test") }
        assertTrue(on.result.ok, on.result.shot.out.message?.text)
        runBlocking { engine.awaitWrites() }
        val before = on.result.shot.out.image!!.asFile().readBytes()
        val stilled = engine.stilledStretches
        val top = PearlFixture.visibleCards(on.result.shot.out.tree!!.asFile()).minBy { it.top }
        val x = (top.left + top.right) / 2
        val y = (top.top + top.bottom) / 2
        val held = runBlocking {
            uc.live.touch("press", x, y, "test", settle = false); delay(50)
            for (i in 1..8) { uc.live.touch("drag", x, y + i * 40, "test", settle = false); delay(50) }
            uc.awaitSettled()
        }
        runBlocking { engine.awaitWrites() }
        assertTrue(engine.stilledStretches > stilled, "애니메이터를 끄지 못했다 — 렌더러의 ValueAnimator 배율 표면이 바뀌었다")
        assertTrue(before.contentEquals(runBlocking { held.pending.written() }.image!!.asFile().readBytes()), "목록 끝을 끄는 동안 그림이 늘어났다")
        runBlocking {
            uc.live.touch("release", x, y + 8 * 40, "test", settle = false)
            uc.awaitSettled()
            uc.boards.exitInteractive(0, "test")
        }
    }

    @Test @Order(5) fun `인터랙티브에서 휠을 넣으면 스크롤되고 누름은 없다`() {
        val on = runBlocking { uc.boards.focus(0, by = "test") }
        assertTrue(on.result.ok, on.result.shot.out.message?.text)
        runBlocking { engine.awaitWrites() }
        val before = on.result.shot.out.image!!.asFile().readBytes()
        val ripples = engine.calmedRipples
        val ok = runBlocking { repeat(6) { uc.live.wheel(540, 1200, 0f, 100f, "test"); delay(16) }; uc.live.wheel(540, 1200, 0f, 0f, "test") }
        assertTrue(ok, "휠을 넣지 못했다")
        val now = runBlocking { uc.awaitSettled() }
        runBlocking { engine.awaitWrites() }
        assertFalse(before.contentEquals(runBlocking { now.pending.written() }.image!!.asFile().readBytes()), "휠 뒤에도 그림이 같다")
        assertEquals(ripples, engine.calmedRipples, "휠이 누름을 만들었다")
        runBlocking { uc.boards.exitInteractive(0, "test") }
    }

    @Test @Order(6) fun `values 값을 얹으면 같은 로더로 그 값을 그린다`() {
        runBlocking { awaitDirectEngine() }
        val xml = PearlFixture.strings
        val old = xml.readText()
        val entries = overlay.parse(xml, old)!!
        assertTrue(entries.size >= 5, "$entries")
        entries.forEach { assertEquals(ResourceLookup.Value(it.value), overlay.lookup(it.key), "${it.key}") }
        val card = ws.now.board!!.cards.first { it.spec.functionName == "PearlListPreview" }.spec
        fun draw(): ByteArray {
            val output = runBlocking { engine.show(card).written() }
            assertTrue(output.ok, output.message?.text)
            return output.image!!.asFile().readBytes()
        }
        val before = draw()
        val gen = engine.loaderGen
        val key = entries.first { it.key.name == "pearl_title" }.key
        assertTrue(overlay.put(xml, old.replace(">Pearl</string>", ">Pick a drink</string>"), listOf(key)))
        assertEquals(ResourceLookup.Value("Pick a drink"), overlay.lookup(key))
        assertFalse(before.contentEquals(draw()), "얹은 값으로 그리지 않았다")
        assertEquals(gen, engine.loaderGen, "로더를 새로 받았다 — 값만 바뀌면 같은 로더다")
        assertTrue(overlay.put(xml, old, listOf(key)))
        assertTrue(before.contentEquals(draw()), "되돌린 값의 그림이 원래 그림과 다르다")
    }

    @Test @Order(6) fun `새 문자열에 R id를 붙이면 다시 준비하지 않고 그 문자열을 쓴 코드를 그린다`() = runBlocking {
        awaitDirectEngine()
        val xml = PearlFixture.strings
        val text = xml.readText().replace("</resources>", "<string name=\"prevue_fresh\">Fresh cup</string></resources>")
        val fresh = ResourceKey("string", "prevue_fresh", "")
        val siblings = overlay.parse(xml, xml.readText())!!.map { it.key }
        assertEquals(ResourceLookup.NoName, overlay.lookup(fresh))
        assertTrue(compiler.declareResources(renderSpec.rClassJars.map(::File), xml.path, siblings, mapOf(fresh to overlay.idOf(fresh)!!)))
        assertTrue(overlay.put(xml, text, listOf(fresh)))
        val source = File(out, "fresh/FreshString.kt").apply {
            parentFile.mkdirs()
            writeText("""
                package com.example.pearl.feature.pearl
                import androidx.compose.material3.Text
                import androidx.compose.runtime.Composable
                import androidx.compose.ui.res.stringResource
                @Composable fun FreshFromResource() { Text(stringResource(R.string.prevue_fresh)) }
                @Composable fun FreshLiteral() { Text("Fresh cup") }
            """.trimIndent())
        }
        val compiled = compiler.compile(ws.module.module, listOf(source))
        assertTrue(compiled.ok, compiled.messages)
        engine.codeChanged()
        val images = listOf("FreshFromResource", "FreshLiteral").map { name ->
            val drawn = engine.show(PreviewSpec("com.example.pearl.feature.pearl.FreshStringKt.$name", name, emptyMap(), null, 0)).written()
            assertTrue(drawn.ok, drawn.message?.text)
            drawn.image!!.asFile().readBytes()
        }
        assertTrue(images[0].contentEquals(images[1]), "새 문자열이 아닌 다른 글자를 그렸다")
    }

    @Test @Order(7) fun `리소스 APK의 음수 치수를 기기처럼 읽는다`() {
        val key = ResourceKey("dimen", "pearl_badge_overlap", "")
        assertEquals(ResourceLookup.Value("-3dp"), overlay.lookup(key))
        val text = """<resources><dimen name="pearl_badge_overlap">-3dp</dimen></resources>"""
        val xml = File(out, "res/values/neg.xml").apply { parentFile.mkdirs(); writeText(text) }
        val entry = overlay.parse(xml, text)!!.single()
        assertEquals(overlay.lookup(key), ResourceLookup.Value(entry.value), "저장 전 XML 값과 렌더러 값이 갈린다 — 47 판정이 낡음으로 간다")
    }

    @Test @Order(8) fun `굴린 뒤의 트리로 겨냥한다`() {
        runBlocking { uc.boards.focus(0, by = "test") }
        val line = "DrinkCard.kt:" + PearlFixture.lineOf(PearlFixture.card, "DrinkName(drink)")
        val top = runBlocking { uc.live.scroll(-1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
        assertTrue(!top.moved, "맨 위에서 위로 굴렸는데 움직였다")
        val before = visible(line)
        val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
        assertTrue(scrolled.moved, "한 화면 굴렸는데 노드 자리가 그대로다")
        val after = visible(line)
        assertTrue(after.map { it.node.sameBox } != before.map { it.node.sameBox }, "굴린 뒤에도 처음 트리다 — ${after.map { it.node.top }}")
        val pick = after.last()
        val touched = runBlocking { uc.live.touchAt("$line#${pick.n}", "tap", "test", settle = true) }
        assertEquals(pick.node, (touched as TouchResult.Settled).aim!!.node, "굴린 뒤의 트리로 겨냥하지 않는다")
        runBlocking { uc.boards.exitInteractive(0, "test") }
    }

    private fun visible(at: String): List<prevue.domain.model.Numbered> =
        when (val touched = runBlocking { uc.live.touchAt(at, "tap", "test", settle = true) }) {
            is TouchResult.Missed -> (touched.miss as prevue.domain.model.Miss.Choose).candidates
            else -> error("한 화면에 카드가 하나뿐이다 — $touched")
        }

    private fun scrollUntil(at: String, number: Int): Int {
        repeat(20) { i ->
            if (visible(at).any { it.n == number }) return i
            val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
            assertTrue(scrolled.moved, "#$number 에 닿기 전에 끝났다")
        }
        error("20화면 안에 #$number 이 안 보인다")
    }

    @Test @Order(9) fun `인터랙티브를 켜자마자 포커스가 없다`() {
        val button = PreviewSpec("com.example.pearl.core.designsystem.PearlButtonKt.PearlButtonPreview", "PearlButtonPreview", emptyMap(), null, 0)
        val session = runBlocking {
            awaitDirectEngine()
            engine.open(button, interactive = true, ownLoader = false)
        }
        try {
            assertTrue(session.opened.out.ok)
            repeat(20) { session.tick() }
            assertEquals(null, engine.touchModeError)
            assertEquals(null, engine.focusedView())
        } finally { runBlocking { session.close() } }
    }

    @Test @Order(10) fun `굴린 뒤의 트리에 배치되지 않은 목록 아이템이 없다`() {
        val on = runBlocking { uc.boards.focus(0, by = "test") }
        assertTrue(on.result.ok, on.result.shot.out.message?.text)
        try {
            val (x, y) = cardCenter(on)
            val now = runBlocking {
                uc.live.touch("press", x, y, "test", settle = false); delay(50)
                for (i in 1..6) { uc.live.touch("drag", x, y - i * 120, "test", settle = false); delay(50) }
                uc.live.touch("release", x, y - 6 * 120, "test", settle = false)
                uc.awaitSettled()
            }
            assertTrue(now.pending.out.ok, "정착한 그림이 없다")
            runBlocking { engine.awaitWrites() }
            val cards = PearlFixture.cards(runBlocking { now.pending.written() }.tree!!.asFile())
            assertTrue(cards.size >= 4, "트리의 목록 카드가 ${cards.size}개")
            assertTrue(cards.none { it.left == 0 }, "왼쪽이 0인 카드 — ${cards.filter { it.left == 0 }.map { it.sameBox }}")
            val overlaps = cards.flatMapIndexed { i, a -> cards.drop(i + 1).filter { other -> a.left < other.right && other.left < a.right && a.top < other.bottom && other.top < a.bottom }.map { a.sameBox to it.sameBox } }
            assertTrue(overlaps.isEmpty(), "겹친 카드 — $overlaps")
        } finally {
            runBlocking { uc.boards.exitInteractive(0, "test") }
        }
    }

    private data class Screen(val name: String, val cards: List<ViewNode>, val shown: List<ViewNode>, val back: ViewNode?, val grid: ViewNode?) {
        val key get() = Triple(name, cards.map { it.sameBox }, back?.sameBox)
        fun back(why: String) = back ?: error("$why — 상세에 ← 노드가 없다")
        fun card(position: Int, why: String) = shown.getOrNull(position) ?: error("$why — 다 보이는 카드가 ${shown.size}개라 ${position + 1}번째가 없다")
    }

    private var app: EntryPoints? = null
    private lateinit var first: Screen
    private var logMark = 0

    private fun openApp() {
        if (app == null) {
            val ui = uc.entryPoints
            app = ui
            ui.startWatching()
            val opened = runBlocking { uc.tabs.openPreview(appFile.path, null, emptyMap(), "test") }
            assertTrue(opened.ok, opened.shot.out.message?.text)
            ws.awaitBoardFilled(timeoutMs = 60_000)
            focus(true)
            first = settled("list", "처음")
            assertTrue(first.shown.size >= 4, "처음 목록에 다 보이는 카드가 ${first.shown.size}개")
        }
        if (!ws.now.interactive) focus(true)
        logMark = logs.size
    }

    private fun focus(on: Boolean) {
        if (on) {
            val focused = runBlocking { uc.boards.focus(0, "test") }
            assertTrue(focused.result.ok, focused.result.shot.out.message?.text)
            scope.launch { app!!.frames.subscribe().count() }
        } else {
            runBlocking { uc.boards.exitInteractive(0, "test") }
        }
    }

    private fun screen(): Screen {
        runBlocking { uc.tabs.catchUp("test"); engine.awaitWrites() }
        val tree = PearlFixture.tree(ws.now.lastResult!!.tree!!.asFile())
        val nodes = tree.nodes
        fun on(name: String) = nodes.any { it.name == name && it.file == "PearlApp.kt" && it.right > it.left && it.bottom > it.top }
        val list = on("PearlScreen")
        val detail = on("DrinkDetailScreen")
        val name = when { list && !detail -> "list"; detail && !list -> "detail"; list -> "both"; else -> "none" }
        val cards = tree.cards.filter { it.file == "PearlScreen.kt" }
        val grid = nodes.firstOrNull { it.name == "LazyVerticalGrid" && it.file == "PearlScreen.kt" }
        val back = nodes.firstOrNull { it.name == "BackButton" && it.right > it.left }
        return Screen(name, cards, cards.filter { NodeTarget.shown(it, tree.live) }, back, grid)
    }

    private fun settled(want: String?, why: String): Screen {
        var last: Screen? = null
        var calm: Screen? = null
        return awaitValue({ "$why — ${want ?: "목록 · 상세"}로 정착하지 않았다. 마지막 정착 ${calm?.name} · 마지막 ${last?.name}" }, timeoutMs = 15_000, pollMs = 300) {
            val screen = runCatching { screen() }.getOrNull() ?: return@awaitValue null
            val same = screen.key == last?.key
            last = screen
            if (same) calm = screen
            screen.takeIf { same && (if (want == null) screen.name == "list" || screen.name == "detail" else screen.name == want) }
        }
    }

    private fun center(node: ViewNode) = (node.left + node.right) / 2 to (node.top + node.bottom) / 2

    private fun click(node: ViewNode) { val (x, y) = center(node); runBlocking { uc.live.touch("tap", x, y, "viewer", settle = false) } }

    private fun wheel(screen: Screen, dy: Float) {
        val (x, y) = center(screen.grid ?: error("목록에 그리드 노드가 없다"))
        runBlocking { repeat(4) { assertTrue(uc.live.wheel(x, y, 0f, dy / 4, "viewer"), "휠을 넣지 못했다") } }
    }

    private fun backToList(screen: Screen, why: String): Screen = if (screen.name == "list") screen else { click(screen.back(why)); settled("list", "$why ←") }

    private fun assertAlive() {
        assertEquals(null, engine.lost.value?.reason, "렌더 스레드를 잃었다")
        val bad = logs.drop(logMark).filter { "실패" in it || "Exception" in it || "ok=false" in it }
        assertTrue(bad.isEmpty(), "감시 · 프레임 루프 로그 — $bad")
    }

    private fun assertAtTop(screen: Screen) {
        val (want, got) = first.shown.first() to (screen.shown.firstOrNull() ?: error("처음 화면이 아니다 — 다 보이는 카드가 없다"))
        assertTrue(kotlin.math.abs(got.top - want.top) < (want.bottom - want.top) / 4, "처음 화면이 아니다 — 맨 위 카드 ${got.sameBox} / 처음 ${want.sameBox}")
    }

    private fun save(file: File, from: String, to: String): String {
        val before = logs.size
        val text = file.readText()
        assertTrue(from in text, "${file.name}에 '$from'이 없다")
        file.writeText(text.replaceFirst(from, to))
        val waited = runBlocking { uc.renderWait.awaitRender(listOf(file.path), 60_000) }
        assertTrue(waited !is prevue.domain.model.WaitResult.TimedOut && waited !is prevue.domain.model.WaitResult.CompileFailed, "$waited")
        return awaitValue({ "저장의 감시 로그 — ${logs.drop(before)}" }, 10_000, pollMs = 100) { logs.drop(before).firstOrNull { it.startsWith("reload [${file.name}]") } }
    }

    @Test @Order(11) fun `굴린 뒤 상세에 들어갔다 나오면 그 자리로 돌아온다`() {
        openApp()
        wheel(settled("list", "시작"), 900f)
        val scrolled = settled("list", "굴림")
        assertFalse(scrolled.shown == first.shown, "휠로 굴렀는데 목록이 그대로다")
        click(scrolled.card(scrolled.shown.size / 2, "카드 클릭"))
        val back = backToList(settled("detail", "카드 클릭"), "상세")
        assertEquals(scrolled.shown.map { it.sameBox }, back.shown.map { it.sameBox }, "돌아온 목록의 자리가 들어가기 전과 다르다")
        assertAlive()
    }

    @Test @Order(12) fun `굴린 직후 touch at 의 번호마다 그 카드를 눌러 상세로 간다`() {
        openApp()
        val at = "PearlScreen.kt:" + PearlFixture.lineOf(screenFile, "DrinkCard(drink, ambient = ambient, onClick = { onDrinkClick(drink) })")
        for (number in 1..6) {
            wheel(settled("list", "#$number 앞"), if (number % 2 == 1) 300f else -150f)
            val list = settled("list", "#$number 앞 굴림")
            val seen = (runBlocking { uc.live.touchAt(at, "tap", "test", settle = true) } as? TouchResult.Missed)?.miss as? prevue.domain.model.Miss.Choose
                ?: error("굴린 뒤 카드 줄이 하나뿐이다")
            val candidate = seen.candidates.getOrNull(number - 1)?.n ?: error("화면 안 카드가 ${seen.candidates.size}개라 ${number}번째가 없다")
            val touched = runBlocking { uc.live.touchAt("$at#$candidate", "tap", "test", settle = true) }
            val aim = (touched as? TouchResult.Settled)?.aim ?: error("#$number 을 누르지 못했다 — $touched")
            val detail = settled(null, "#$number")
            assertEquals("detail", detail.name, "#$number(${aim.node.sameBox} · ${aim.x},${aim.y})을 눌렀는데 상세가 아니다")
            val back = runBlocking { uc.live.touchAt("DrinkDetailScreen.kt:${detail.back("#$number").line}", "tap", "test", settle = true) }
            assertTrue(back is TouchResult.Settled, "← 를 누르지 못했다 — $back")
            assertEquals(list.shown.map { it.sameBox }, settled("list", "#$number 뒤 ←").shown.map { it.sameBox }, "#$number 에서 돌아온 목록의 자리가 다르다")
        }
        assertAlive()
    }

    @Test @Order(13) fun `카드를 길게 눌러도 상세로 간다`() {
        openApp()
        val (x, y) = center(settled("list", "시작").card(0, "롱프레스"))
        val touched = runBlocking { uc.live.touch("long", x, y, "test", settle = true) }
        assertTrue(touched is TouchResult.Settled && touched.result.ok, "롱프레스를 넣지 못했다 — $touched")
        backToList(settled("detail", "롱프레스"), "롱프레스")
        assertAlive()
    }

    @Test @Order(14) fun `상세에서 컴파일이 필요한 저장을 해도 처음 화면이다`() {
        openApp()
        wheel(settled("list", "시작"), 600f)
        click(settled("list", "굴림").card(0, "카드 클릭"))
        settled("detail", "카드 클릭")
        val line = save(screenFile, "fontWeight = FontWeight.Bold", "fontWeight = FontWeight.ExtraBold")
        assertTrue(line.contains("ok=true") && !line.endsWith(" literals"), "컴파일 저장 길이 아니다 — $line")
        assertAtTop(settled("list", "컴파일 저장"))
        assertAlive()
    }

    @Test @Order(15) fun `상세에서 리터럴만 바꿔 저장해도 값만 갈아 끼우지 않고 처음 화면이다`() {
        openApp()
        focus(false)
        save(screenFile, "fontSize = 28.sp", "fontSize = 29.sp")
        val open = save(screenFile, "fontSize = 29.sp", "fontSize = 30.sp")
        assertTrue(open.contains("ok=true") && open.endsWith(" literals"), "인터랙티브 밖에서 리터럴 길이 열리지 않았다 — $open")
        val surfaces = RendererSurfaces(engine.renderer).opened()
        fun runtime() = (surfaces.sharedLoader.value.get(surfaces.manager.value) as ClassLoader).parent
        val patched = runtime()
        val recompiled = save(screenFile, "fontSize = 30.sp", "fontSize = (28 + 2).sp")
        assertTrue(recompiled.contains("ok=true") && !recompiled.endsWith(" literals"), recompiled)
        assertTrue(runtime() !== patched, "패치된 런타임 값이 새로 컴파일한 세대로 넘어갔다")
        save(screenFile, "fontSize = (28 + 2).sp", "fontSize = 30.sp")
        focus(true)
        click(settled("list", "다시 켬").card(0, "카드 클릭"))
        settled("detail", "카드 클릭")
        val line = save(screenFile, "fontSize = 30.sp", "fontSize = 31.sp")
        assertTrue(line.contains("ok=true") && !line.endsWith(" literals"), "인터랙티브 중에 리터럴 값만 갈아 끼웠다 — $line")
        assertAtTop(settled("list", "리터럴 저장"))
        assertAlive()
    }

    @Test @Order(16) fun `전환 도중의 탭도 정착하고 렌더 스레드를 잃지 않는다`() {
        openApp()
        val card = settled("list", "시작").card(0, "카드")
        repeat(3) { i ->
            click(card)
            val back = settled("detail", "${i + 1}회 카드 클릭").back("${i + 1}회")
            val before = uc.screen.value?.seq ?: 0
            click(back)
            awaitUntil("${i + 1}회 ← 뒤 나가는 전환의 프레임") { (uc.screen.value?.seq ?: 0) >= before + 2 }
            click(card)
            backToList(settled(null, "${i + 1}회 ← 직후 탭"), "${i + 1}회")
        }
        assertAlive()
    }

    @Test @Order(17) fun `인터랙티브를 다시 켜도 앞 세션의 로더가 남지 않는다`() {
        openApp()
        var weight = if ("FontWeight.ExtraBold" in screenFile.readText()) "ExtraBold" else "Bold"
        fun session(index: Int) {
            if (index % 2 == 0) { focus(false); focus(true) } else {
                val next = if (weight == "Bold") "ExtraBold" else "Bold"
                save(screenFile, "fontWeight = FontWeight.$weight", "fontWeight = FontWeight.$next")
                weight = next
            }
            click(settled("list", "다시 시작 $index").card(0, "카드 클릭"))
            backToList(settled("detail", "카드 클릭 $index"), "카드 클릭 $index")
        }
        val retiredLoaders = List(6) { i ->
            session(i)
            WeakReference(checkNotNull(engine.shownAdapter()?.javaClass?.classLoader) { "세션 $i 의 로더가 없다" })
        }
        session(retiredLoaders.size)
        val classLoading = ManagementFactory.getClassLoadingMXBean()
        val loadedClasses = mutableListOf<Int>()
        var retainedSessions = retiredLoaders.indices.toList()
        val allCollected = eventually(timeoutMs = 10_000, pollMs = 200) {
            System.gc()
            loadedClasses += classLoading.loadedClassCount
            retainedSessions = retiredLoaders.indices.filterNot { retiredLoaders[it].refersTo(null) }
            retainedSessions.isEmpty()
        }
        assertTrue(allCollected) {
            "앞 세션의 로더가 남는다 — 세션 $retainedSessions · GC ${loadedClasses.size}회 · 시도별 클래스 수 $loadedClasses"
        }
        assertAlive()
    }

    @Test @Order(18) fun `게으른 목록의 #N 은 목록 전체에서 N번째라 화면 단위로 굴려 그 카드를 누른다`() {
        openApp()
        val at = "PearlScreen.kt:" + PearlFixture.lineOf(screenFile, "DrinkCard(drink, ambient = ambient, onClick = { onDrinkClick(drink) })")
        val screens = scrollUntil(at, 50)
        assertTrue(screens >= 1, "#50 이 처음부터 보였다 — 굴림을 재지 못한다")
        val touched = runBlocking { uc.live.touchAt("$at#50", "tap", "test", settle = true) }
        assertTrue(touched is TouchResult.Settled && touched.aim!!.index == 50, "$touched")
        backToList(settled("detail", "#50 누름"), "#50")
        assertAlive()
    }

    @Test @Order(19) fun `scroll 은 나타난 · 사라진 카드를 key 로 알리고 나타난 카드의 at 으로 그 카드를 누른다`() {
        openApp()
        runBlocking { uc.live.scroll(-10.0, horizontal = false, at = null, by = "test") }
        fun seen(): Set<Any?> {
            val grid = runBlocking { uc.awaitSettled() }.look.tree.states.single { it.total == PearlFixture.DRINKS }
            return grid.items.filter { ScrollReport.visible(grid, it) > 0 }.map { it.key }.toSet()
        }
        val before = seen()
        val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
        val after = seen()
        val list = scrolled.container!!.list ?: error("게으른 그리드를 굴렸는데 container 에 목록 요약이 없다 — $scrolled")
        assertEquals(PearlFixture.DRINKS, list.total)
        assertEquals(true, list.canScrollForward)
        assertEquals(true, list.canScrollBackward)
        assertEquals(after - before, scrolled.appeared.map { it.key }.toSet(), "나타난 카드가 굴리기 전후 key 의 차집합이 아니다")
        assertEquals(before - after, scrolled.disappeared.map { it.key }.toSet(), "사라진 카드가 굴리기 전후 key 의 차집합이 아니다")
        assertTrue(scrolled.appeared.isNotEmpty() && scrolled.disappeared.isNotEmpty(), "$scrolled")
        for (item in scrolled.appeared) {
            assertTrue(item.key != null && item.box != null && item.at?.startsWith("PearlScreen.kt:") == true, "$item")
            assertTrue(item.semantics?.text?.isNotEmpty() == true && "click" in item.semantics!!.actions, "카드의 시맨틱이 없다 — $item")
        }
        assertTrue(scrolled.disappeared.all { it.semantics?.text != null }, "사라진 카드의 시맨틱이 없다 — ${scrolled.disappeared}")
        val pick = scrolled.appeared.first { it.visible == 1.0 }
        val touched = runBlocking { uc.live.touchAt(pick.at!!, "tap", "test", settle = true) }
        assertEquals(pick.box, (touched as TouchResult.Settled).aim!!.node.sameBox, "나타난 카드의 at 이 그 카드가 아니다")
        backToList(settled("detail", "${pick.at} 누름"), pick.at!!)
        assertAlive()
    }

    @Test @Order(20) fun `맨 위에 패딩 있는 전폭 머리글이 있어도 #N 은 목록 순번이다`() {
        openApp()
        val items = "items(state.drinks, key = { it.id }) { drink ->"
        val header = "item(span = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }) {\n" +
            "                        Text(\"Pearl\", fontSize = 28.sp, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))\n" +
            "                    }\n                    "
        save(screenFile, items, header + items)
        try {
            settled("list", "머리글 저장")
            val at = "PearlScreen.kt:" + PearlFixture.lineOf(screenFile, "DrinkCard(drink, ambient = ambient, onClick = { onDrinkClick(drink) })")
            scrollUntil(at, 30)
            val touched = runBlocking { uc.live.touchAt("$at#30", "tap", "test", settle = true) }
            assertTrue(touched is TouchResult.Settled && touched.aim!!.index == 30, "머리글 아래에서 #30 이 목록 순번이 아니다 — $touched")
            backToList(settled("detail", "#30 누름"), "#30")
        } finally {
            save(screenFile, header + items, items)
        }
    }

    @Test @Order(20) fun `아이템 루트마다 패딩이 있어도 #N 은 목록 순번이다`() {
        openApp()
        val card = "DrinkCard(drink, ambient = ambient, onClick = { onDrinkClick(drink) })"
        val padded = "DrinkCard(drink, Modifier.padding(6.dp), ambient = ambient, onClick = { onDrinkClick(drink) })"
        val at = "PearlScreen.kt:" + PearlFixture.lineOf(screenFile, card)
        save(screenFile, card, padded)
        try {
            settled("list", "카드 패딩 저장")
            scrollUntil(at, 30)
            val touched = runBlocking { uc.live.touchAt("$at#30", "tap", "test", settle = true) }
            assertTrue(touched is TouchResult.Settled && touched.aim!!.index == 30, "패딩 카드에서 #30 이 목록 순번이 아니다 — $touched")
            backToList(settled("detail", "#30 누름"), "#30")
        } finally {
            save(screenFile, padded, card)
        }
    }

    @Test @Order(21) fun `render at 은 애니메이션 API마다 그 시점의 프레임을 그리고 delay 도 같은 시계로 민다`() {
        fun fill(fn: String, ms: Long): Pair<Double, List<String>> {
            val fqn = "com.example.pearl.feature.pearl.AnimationPreviewsKt.$fn"
            assertTrue(runBlocking { uc.tabs.openPreview(fqn, null, emptyMap(), "test") }.ok, fqn)
            val shown = runBlocking { uc.live.renderAt(ms, "test") }
            runBlocking { engine.awaitWrites() }
            assertTrue(shown.ok, shown.shot.out.message?.text)
            val img = javax.imageio.ImageIO.read(shown.shot.out.image!!.asFile())
            val y = img.height / 2
            val red = (0 until img.width).count { x -> img.getRGB(x, y).let { (it shr 16 and 0xff) > 200 && (it shr 8 and 0xff) < 80 } }
            return red.toDouble() / img.width to shown.shot.out.warnings
        }
        for (fn in listOf("AnimatableBarPreview", "TransitionBarPreview", "AnimateAsStateBarPreview")) {
            assertEquals(0.0, fill(fn, 0).first, 0.02, "$fn at 0")
            assertEquals(0.3, fill(fn, 300).first, 0.05, "$fn at 300")
            val (end, warnings) = fill(fn, 1600)
            assertEquals(1.0, end, 0.02, "$fn at 1600")
            assertTrue(warnings.isEmpty(), "$fn $warnings")
        }
        for ((fn, ms, want) in listOf(
            Triple("DelayedBarPreview", 300L, 0.0), Triple("DelayedBarPreview", 1600L, 1.0),
            Triple("TickingBarPreview", 10_050L, 0.5),
        )) {
            val (red, warnings) = fill(fn, ms)
            assertEquals(want, red, 0.02, "$fn at $ms")
            assertTrue(warnings.isEmpty(), "$fn $warnings")
        }
        val (_, warnings) = fill("BackgroundBarPreview", 300)
        assertTrue(warnings.any { "백그라운드" in it }, "백그라운드 코루틴을 알리지 않았다 — $warnings")
        assertAlive()
    }

    @Test @Order(22) fun `공유 요소 전환으로 감싼 프리뷰도 트리에 화면이 실리고 touch at 으로 누른다`() {
        val file = PearlFixture.sharedTransition
        assertTrue(runBlocking { uc.tabs.openPreview(file.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 60_000)
        val on = runBlocking { uc.boards.focus(0, by = "test") }
        assertTrue(on.result.ok, on.result.shot.out.message?.text)
        try {
            fun lines(): Set<Int> {
                runBlocking { engine.awaitWrites() }
                return PearlFixture.tree(ws.now.lastResult!!.tree!!.asFile()).nodes.filter { it.file == file.name && it.right > it.left }.map { it.line }.toSet()
            }
            val ball = PearlFixture.lineOf(file, "Box(")
            val detail = PearlFixture.lineOf(file, "Text(\"detail\", Modifier.padding(8.dp))")
            assertTrue(ball in lines(), "목록의 공(${file.name}:$ball)이 트리에 없다 — ${lines()}")
            val touched = runBlocking { uc.live.touchAt("${file.name}:$ball", "tap", "test", settle = true) }
            assertTrue(touched is TouchResult.Settled, "$touched")
            assertTrue(detail in lines(), "눌렀는데 상세(${file.name}:$detail)가 트리에 없다 — ${lines()}")
        } finally {
            runBlocking { uc.boards.exitInteractive(0, "test") }
        }
    }

    @Test @Order(23) fun `목록 상태가 없는 스크롤은 시맨틱 내용으로 나타남 · 사라짐을 맞춘다`() {
        val file = PearlFixture.scroll
        assertTrue(runBlocking { uc.tabs.openPreview(file.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 60_000)
        val on = runBlocking { uc.boards.focus(0, by = "test") }
        assertTrue(on.result.ok, on.result.shot.out.message?.text)
        try {
            val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
            assertTrue(scrolled.moved, "$scrolled")
            assertEquals(null, scrolled.container!!.list)
            fun row(text: String?) = text!!.removePrefix("행 ").toInt()
            val came = scrolled.appeared.map { row(it.semantics?.text) }
            val went = scrolled.disappeared.map { row(it.semantics?.text) }
            assertTrue(came.isNotEmpty() && went.isNotEmpty(), "$scrolled")
            assertTrue(came.min() > went.max(), "아래로 굴렸는데 나타난 행($came)이 사라진 행($went) 아래가 아니다")
            val line = PearlFixture.lineOf(file, "Text(")
            for (item in scrolled.appeared) {
                val semantics = item.semantics!!
                assertEquals("Checkbox", semantics.role)
                assertEquals(if (row(semantics.text) % 2 == 0) "On" else "Off", semantics.toggleableState)
                assertEquals(setOf("click"), semantics.actions)
                assertTrue(item.at?.startsWith("${file.name}:$line") == true, "$item")
            }
        } finally {
            runBlocking { uc.boards.exitInteractive(0, "test") }
        }
    }

    @Test @Order(24) fun `뷰어로 누른 정착과 에이전트가 누른 정착이 같은 그림 · 트리다`() {
        val file = PearlFixture.sharedTransition
        assertTrue(runBlocking { uc.tabs.openPreview(file.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 60_000)
        val ball = PearlFixture.lineOf(file, "Box(")
        val detail = PearlFixture.lineOf(file, "Text(\"detail\", Modifier.padding(8.dp))")
        fun tap(viewer: Boolean): Pair<ByteArray, List<ViewNode>> {
            val on = runBlocking { uc.boards.focus(0, by = "test") }
            assertTrue(on.result.ok, on.result.shot.out.message?.text)
            try {
                runBlocking { engine.awaitWrites() }
                val node = PearlFixture.tree(on.result.shot.out.tree!!.asFile()).nodes.first { it.file == file.name && it.line == ball && it.right > it.left }
                val (x, y) = center(node)
                runBlocking { uc.awaitSettled() }
                val out = if (viewer) {
                    runBlocking { uc.live.touch("tap", x, y, "viewer", settle = false) }
                    awaitValue("뷰어 경로의 상세 정착", 10_000) {
                        (ws.now.lastResult as? prevue.domain.model.Settled)?.shot?.out
                            ?.takeIf { output -> runCatching { PearlFixture.tree(output.tree!!.asFile()).nodes.any { it.file == file.name && it.line == detail } }.getOrDefault(false) }
                    }
                } else {
                    val touched = runBlocking { uc.live.touch("tap", x, y, "test", settle = true) } as TouchResult.Settled
                    assertEquals(true, touched.result.settled, "에이전트 경로가 정착하지 않았다")
                    touched.result.shot.out
                }
                runBlocking { engine.awaitWrites() }
                assertTrue(out.ok, out.message?.text)
                return out.image!!.asFile().readBytes() to PearlFixture.tree(out.tree!!.asFile()).nodes
            } finally {
                runBlocking { uc.boards.exitInteractive(0, "test") }
            }
        }
        val (viewerPng, viewerTree) = tap(viewer = true)
        val (agentPng, agentTree) = tap(viewer = false)
        assertTrue(viewerTree.any { it.file == file.name && it.line == detail }, "눌렀는데 상세가 아니다")
        assertEquals(viewerTree, agentTree, "정착 트리가 경로마다 다르다")
        assertTrue(viewerPng.contentEquals(agentPng), "정착 그림이 경로마다 다르다")
        assertAlive()
    }

    @Test @Order(25) fun `scroll until 은 네 모양에서 대상이 다 보일 때 멈추고 found 의 at 으로 그 칸을 누른다`() {
        val file = PearlFixture.until
        assertTrue(runBlocking { uc.tabs.openPreview(file.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 60_000)
        val line = PearlFixture.lineOf(file, "Text(")
        fun until(target: String, horizontal: Boolean, amount: Double = 10.0) =
            runBlocking { uc.live.scroll(amount, horizontal, at = null, by = "test", until = target) } as ScrollResult.Settled
        for ((card, horizontal, number) in listOf(Triple(0, false, 87), Triple(1, true, 23), Triple(2, false, 27), Triple(3, true, 31))) {
            for (target in listOf("${number}번", "${file.name}:$line#$number")) {
                val on = runBlocking { uc.boards.focus(card, by = "test") }
                assertTrue(on.result.ok, on.result.shot.out.message?.text)
                try {
                    var scrolled = until(target, horizontal)
                    var calls = 1
                    while (scrolled.found == null && scrolled.moved && calls < 3) { scrolled = until(target, horizontal); calls++ }
                    val found = scrolled.found ?: error("카드 $card · $target 를 $calls 번에 못 찾았다: $scrolled")
                    assertEquals("${number}번", found.semantics?.text, "카드 $card · $target: $found")
                    assertTrue(found.visible >= 0.99, "카드 $card · $target 가 다 보이지 않은 채 멈췄다: $found")
                    val touched = runBlocking { uc.live.touchAt(found.at!!, "tap", "test", settle = true) }
                    assertTrue(touched is TouchResult.Settled, "카드 $card · ${found.at}: $touched")
                    val picked = until("선택됨", horizontal, amount = 0.0)
                    assertFalse(picked.moved, "$picked")
                    assertEquals("${number}번 선택됨", picked.found?.semantics?.text, "카드 $card · ${found.at} 로 다른 칸을 눌렀다: $picked")
                } finally {
                    runBlocking { uc.boards.exitInteractive(card, "test") }
                }
            }
        }
    }

    @Test @Order(26) fun `scroll until 이 못 찾으면 상한만큼 굴리고 found 가 비며 더 굴릴 수 있는지 싣는다`() {
        val file = PearlFixture.until
        assertTrue(runBlocking { uc.tabs.openPreview(file.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 60_000)
        val on = runBlocking { uc.boards.focus(0, by = "test") }
        assertTrue(on.result.ok, on.result.shot.out.message?.text)
        try {
            val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test", until = "없는 칸") } as ScrollResult.Settled
            assertTrue(scrolled.sought && scrolled.moved, "$scrolled")
            assertEquals(null, scrolled.found)
            assertEquals(true, scrolled.container?.list?.canScrollForward, "$scrolled")
            val plain = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
            val sought = scrolled.container!!.list!!.first!!
            val rolled = plain.container!!.list!!.first!! - sought
            assertTrue(sought > 0 && kotlin.math.abs(sought - rolled) <= 1, "못 찾은 until 이 그냥 scroll 과 다른 거리를 굴렸다: $sought / $rolled")
        } finally {
            runBlocking { uc.boards.exitInteractive(0, "test") }
        }
    }

    @Test @Order(27) fun `scroll 의 passed 는 네 모양에서 굴린 범위의 빈틈을 겹치지 않게 메운다`() {
        val file = PearlFixture.until
        assertTrue(runBlocking { uc.tabs.openPreview(file.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 60_000)
        fun numbers(items: List<Semantics?>) = items.map { it?.text?.removeSuffix("번")?.toInt() ?: error("글자 없는 칸: $items") }
        for ((card, horizontal) in listOf(0 to false, 1 to true, 2 to false, 3 to true)) {
            val on = runBlocking { uc.boards.focus(card, by = "test") }
            assertTrue(on.result.ok, on.result.shot.out.message?.text)
            try {
                val scrolled = runBlocking { uc.live.scroll(5.0, horizontal, at = null, by = "test") } as ScrollResult.Settled
                val was = numbers(scrolled.disappeared.map { it.semantics })
                val passed = numbers(scrolled.passed.map { it.semantics })
                val now = numbers(scrolled.appeared.map { it.semantics })
                assertTrue(passed.isNotEmpty(), "카드 $card: passed 가 비었다 — $scrolled")
                assertEquals((1..now.max()).toList(), was + passed + now, "카드 $card: 직전 $was · 지나감 $passed · 지금 $now")
            } finally {
                runBlocking { uc.boards.exitInteractive(card, "test") }
            }
        }
    }

    private fun single(fqn: String): prevue.domain.model.PreviewSpec {
        assertTrue(runBlocking { uc.tabs.openPreview(fqn, null, emptyMap(), "test") }.ok, fqn)
        runBlocking { engine.awaitWrites() }
        return ws.now.current!!
    }

    private fun forDirectEngine(fqn: String): prevue.domain.model.PreviewSpec {
        val preview = single(fqn)
        runBlocking { awaitDirectEngine() }
        return preview
    }

    private suspend fun awaitDirectEngine() {
        if (ws.now.interactive) uc.boards.exitInteractiveCurrent("test")
        assertFalse(ws.now.interactive, "포커스를 풀어도 인터랙티브다 — QuietFill 이 엔진을 같이 쓴다")
        ws.awaitBoardFilled(timeoutMs = 60_000)
        engine.awaitWrites()
    }

    private fun redShare(img: prevue.domain.model.Bitmap): Double {
        val y = img.height / 2
        return (0 until img.width).count { x -> img.pixels[y * img.width + x].let { (it shr 16 and 0xff) > 200 && (it shr 8 and 0xff) < 80 } }.toDouble() / img.width
    }

    private fun aside(preview: prevue.domain.model.PreviewSpec): prevue.domain.model.RenderOutput {
        val out = runBlocking { engine.showAside(preview.copy(previewId = preview.previewId + "@aside")).out }
        assertTrue(out.ok, out.message?.text)
        return out
    }

    @Test @Order(28) fun `옆 태스크로 한 장 그려도 라이브의 애니메이션 시각이 건너뛰지 않는다`() {
        val animatedBar = forDirectEngine("com.example.pearl.feature.pearl.AnimationPreviewsKt.AnimatableBarPreview")
        val other = forDirectEngine("com.example.pearl.feature.pearl.AnimationPreviewsKt.TransitionBarPreview")
        val session = runBlocking { engine.open(animatedBar, interactive = true, ownLoader = false) }
        try {
            assertTrue(session.opened.out.ok, session.opened.out.message?.text)
            val before = redShare(session.tick(forceImage = true).image!!)
            aside(other)
            val after = redShare(session.tick(forceImage = true).image!!)
            println("[spike] 옆 그림 전 $before · 뒤 $after")
            assertTrue(before < 0.4, "첫 틱에 막대가 ${before}만큼 찼다 — 건너뜀을 잴 수 없다")
            assertTrue(after - before < 0.4, "옆 그림 한 장 뒤 한 틱에 막대가 $before → $after — 라이브 시계가 건너뛰었다")
        } finally {
            runBlocking { session.close() }
        }
        assertAlive()
    }

    @Test @Order(29) fun `옆 태스크로 그리고 놓아도 라이브 세션은 끌면 그림이 바뀐다`() {
        val list = forDirectEngine("com.example.pearl.feature.pearl.PearlPreviewsKt.PearlListPreview")
        val other = forDirectEngine("com.example.pearl.feature.pearl.PearlPreviewsKt.PearlEmptyPreview")
        val session = runBlocking { engine.open(list, interactive = true, ownLoader = false) }
        try {
            assertTrue(session.opened.out.ok, session.opened.out.message?.text)
            runBlocking { engine.awaitWrites() }
            val card = PearlFixture.visibleCards(runBlocking { session.opened.written() }.tree!!.asFile()).maxBy { it.bottom }
            val (x, y) = (card.left + card.right) / 2 to (card.top + card.bottom) / 2
            val first = session.tick(forceImage = true).image!!
            repeat(3) { aside(other) }
            // 외부: Compose 속도 추적은 터치 사이가 40ms를 넘으면 멈춤으로 보고 관성을 버린다 — 걸음 시계로 부하와 떼어 놓는다
            runBlocking {
                suspend fun step(ms: Long) = session.renderAt(ms, 16).out.also { assertTrue(it.ok, it.message?.text) }
                step(16)
                session.touch("press", x, y)
                for (i in 1..8) { step(16); session.touch("drag", x, y - i * 150) }
                step(16)
                session.touch("release", x, y - 8 * 150)
                step(1000)
            }
            val now = session.tick(forceImage = true).image!!
            assertFalse(samePixels(first, now), "옆 그림 세 장 뒤 끌어도 그림이 같다 — 라이브 세션이 옆 태스크를 놓을 때 깨졌다")
        } finally {
            runBlocking { session.close() }
        }
        assertAlive()
    }

    @Test @Order(30) fun `기기를 고르면 다른 자세를 그 크기로 미리 그리고 라이브는 그대로 조작된다`() {
        assertTrue(runBlocking { uc.tabs.openPreview(PearlFixture.board!!.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 120_000)
        val fold8 = ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8)
        val on = runBlocking { uc.boards.focus(0, by = "test", size = fold8) }
        try {
            assertTrue(on.result.ok, on.result.shot.out.message?.text)
            awaitUntil("자세별 그림 세 장 — ${uc.status.read().postures.keys}", 30_000, pollMs = 50) { uc.status.read().postures.keys.count { it is ScreenSize.Device && it.model == DeviceModel.GALAXY_Z_FOLD8 } == 5 }
            runBlocking { engine.awaitWrites() }
            val sizes = uc.status.read().postures.filterKeys { it is ScreenSize.Device && it.model == DeviceModel.GALAXY_Z_FOLD8 }.map { (size, shot) -> size to javax.imageio.ImageIO.read(shot.out.image!!.asFile()).let { it.width to it.height } }.toMap()
            assertEquals(
                mapOf(
                    ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8, folded = true) to (1248 to 1972),
                    fold8.copy(orientation = DeviceOrientation.PORTRAIT) to (1848 to 2448),
                    fold8.copy(orientation = DeviceOrientation.LANDSCAPE_RIGHT) to (2448 to 1848),
                    fold8.copy(folded = true) to (1972 to 1248),
                    fold8.copy(folded = true, orientation = DeviceOrientation.LANDSCAPE_RIGHT) to (1972 to 1248),
                ),
                sizes,
            )
            val png = on.result.shot.out.image!!.asFile()
            val before = javax.imageio.ImageIO.read(png)
            val (x, y) = cardCenter(on)
            val now = runBlocking {
                uc.live.touch("press", x, y, "test", settle = false); delay(50)
                for (i in 1..8) { uc.live.touch("drag", x, y - i * 150, "test", settle = false); delay(50) }
                uc.live.touch("release", x, y - 8 * 150, "test", settle = false)
                uc.awaitSettled()
            }
            runBlocking { engine.awaitWrites() }
            assertFalse(samePixels(before, javax.imageio.ImageIO.read(runBlocking { now.pending.written() }.image!!.asFile())), "자세별 그림을 그린 뒤 끌어도 그림이 같다")
        } finally {
            runBlocking { uc.boards.exitInteractive(0, "test") }
        }
        assertAlive()
    }

    @Test @Order(37) fun `render at 뒤 조작은 실제 시계로 애니메이션을 끝까지 돌린다`() {
        single("com.example.pearl.feature.pearl.AnimationPreviewsKt.AnimatableBarPreview")
        val at = runBlocking { uc.live.renderAt(300, "test") }
        assertTrue(at.ok, at.shot.out.message?.text)
        val touched = runBlocking { uc.live.touch("tap", 1, 1, "test", settle = true) }
        val shot = (touched as TouchResult.Settled).result
        assertTrue(shot.ok, shot.shot.out.message?.text)
        runBlocking { engine.awaitWrites() }
        val img = ImageIO.read(shot.shot.out.image!!.asFile())
        val y = img.height / 2
        val red = (0 until img.width).count { x -> img.getRGB(x, y).let { (it shr 16 and 0xff) > 200 && (it shr 8 and 0xff) < 80 } }.toDouble() / img.width
        assertEquals(1.0, red, 0.05, "render at 뒤 터치로 정착한 막대가 $red 만큼만 찼다 — 걸음 시계가 남아 실제 시간을 따르지 않는다")
        assertAlive()
    }

    @Test @Order(36) fun `중첩 클래스 제공자도 값 개수만큼 카드가 된다`() {
        assertTrue(runBlocking { uc.tabs.openPreview(PearlFixture.nestedProvider.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 120_000)
        assertEquals(3, ws.now.board!!.cards.size, "제공자 값(사과 · 배 · 귤)마다 카드 한 장")
        assertAlive()
    }

    @Test @Order(37) fun `object 제공자도 값마다 카드가 되고 각자 그려진다`() {
        assertTrue(runBlocking { uc.tabs.openPreview(PearlFixture.objectProvider.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 120_000)
        val cards = ws.now.board!!.cards
        assertEquals(3, cards.size, "제공자 값(봄 · 여름이 오면 · 가을 그리고 겨울)마다 카드 한 장")
        val outs = cards.map { (it.result as? CardResult.Drawn)?.shot?.out }
        assertTrue(outs.all { it?.ok == true }, "카드마다 렌더 성공 — ${outs.map { it?.status }}")
        val pixels = outs.map { out -> ImageIO.read(out!!.image!!.asFile()).let { img -> img.getRGB(0, 0, img.width, img.height, null, 0, img.width).toList() } }
        assertEquals(3, pixels.toSet().size, "값마다 다른 그림")
        assertAlive()
    }

    @Test @Order(38) fun `companion object 제공자와 기본값 생성자 인자 제공자도 값마다 카드가 되고 각자 그려진다`() {
        assertTrue(runBlocking { uc.tabs.openPreview(PearlFixture.companionProvider.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 120_000)
        val cards = ws.now.board!!.cards
        val perPreview = cards.groupingBy { it.spec.fqn.substringAfterLast('.') }.eachCount()
        assertEquals(mapOf("CompanionProviderPreview" to 3, "DefaultArgProviderPreview" to 2), perPreview, "제공자 값마다 카드 한 장")
        val outs = cards.map { (it.result as? CardResult.Drawn)?.shot?.out }
        assertTrue(outs.all { it?.ok == true }, "카드마다 렌더 성공 — ${outs.map { it?.status }}")
        val pixels = outs.map { out -> ImageIO.read(out!!.image!!.asFile()).let { img -> img.getRGB(0, 0, img.width, img.height, null, 0, img.width).toList() } }
        assertEquals(5, pixels.toSet().size, "값마다 다른 그림")
        assertAlive()
    }

    @Test @Order(31) fun `내용 크기 컴포넌트도 기기를 고르면 기기 화면 크기로 그린다`() {
        assertTrue(runBlocking { uc.tabs.openPreview(PearlFixture.board!!.path, null, emptyMap(), "test") }.ok)
        ws.awaitBoardFilled(timeoutMs = 120_000)
        val index = ws.now.board!!.cards.indexOfFirst { it.spec.fqn.endsWith("DrinkByKindPreview") }
        assertTrue(index >= 0, "보드에 DrinkByKindPreview 카드가 없다")
        val s26 = ScreenSize.Device(DeviceModel.GALAXY_S26)
        val on = runBlocking { uc.boards.focus(index, by = "test", size = s26) }
        try {
            assertTrue(on.result.ok, on.result.shot.out.message?.text)
            val png = javax.imageio.ImageIO.read(on.result.shot.out.image!!.asFile())
            assertEquals(1080 to 2340, png.width to png.height)
        } finally {
            runBlocking { uc.boards.exitInteractive(index, "test") }
        }
        assertAlive()
    }

    @Test @Order(39) fun `세대를 교체해도 살아 있는 공유 세션은 해제할 때까지 로더를 쥔다`() = runBlocking {
        awaitDirectEngine()
        val preview = ws.now.board!!.focusCard.spec
        assertTrue(engine.show(preview).out.ok)
        val surfaces = RendererSurfaces(engine.renderer).opened()
        fun shared() = surfaces.sharedLoader.value.get(surfaces.manager.value) as com.android.tools.rendering.classloading.ModuleClassLoader
        val previous = shared()
        engine.codeChanged()
        assertFalse(previous.isDisposed, "살아 있는 세션의 로더가 먼저 폐기됐다")
        assertTrue(engine.showAside(preview, tree = true).out.ok)
        val replacement = shared()
        assertTrue(previous !== replacement, "세대가 바뀌었는데 같은 로더를 받았다")
        assertTrue(previous.parent !== replacement.parent, "옆 그림이 옛 라이브의 라이브러리를 공유한다")
        assertFalse(previous.isDisposed, "옆 태스크가 라이브 세션의 로더를 폐기했다")
        engine.disposeLive()
        assertTrue(previous.isDisposed, "마지막 세션을 해제해도 옛 공유 로더가 남았다")
        assertFalse(replacement.isDisposed, "현재 세대 로더까지 폐기됐다")
        val liveAgain = engine.show(preview).out
        assertTrue(liveAgain.ok && liveAgain.freshLoader, "옆 그림에서 라이브로 돌아오면 새 로더다")
        assertFalse(engine.show(preview).out.freshLoader, "같은 라이브 로더를 다시 썼다")
        val latest = shared()
        engine.disposeLive()
        engine.buildChanged()
        assertTrue(latest.isDisposed, "외부 빌드 뒤 사용하지 않는 옛 로더가 남았다")
        assertTrue(engine.show(preview).out.ok)
        assertTrue(shared().parent !== latest.parent)
    }

    @Test @Order(40) fun `렌더에 쓴 프로젝트 클래스 경로는 라이브러리 바이트 캐시 의존에서 빠진다`() = runBlocking {
        awaitDirectEngine()
        val preview = ws.now.board!!.focusCard.spec
        assertTrue(engine.show(preview).out.ok)
        val surfaces = RendererSurfaces(engine.renderer).opened()
        val shared = surfaces.sharedLoader.value.get(surfaces.manager.value)
        val identities = RendererSurfaces.field(com.android.tools.render.LibraryClassBinaryCache::class.java, "currentLibraryIdentities").get(null) as Map<*, *>
        assertTrue(identities.isNotEmpty(), "라이브러리 캐시가 비어 검증하지 못했다")
        assertTrue(renderSpec.projectClassPath.none { it in identities }, "프로젝트 산출물이 라이브러리 캐시 의존에 섞였다")
        val name = preview.fqn.substringBeforeLast('.')
        assertTrue(Class.forName(name, false, shared as ClassLoader).classLoader === shared, "프로젝트 클래스가 호스트로 샜다")
    }

    @Test @Order(41) fun `만들다 실패한 태스크는 공유 로더를 쥐지 않아 세대를 바꾸면 그 로더가 폐기된다`() = runBlocking {
        awaitDirectEngine()
        val preview = ws.now.board!!.focusCard.spec
        val owner = preview.fqn.substringBeforeLast('.')
        val initial = engine.show(preview).out
        assertTrue(initial.ok, initial.message?.text)
        engine.preloadNext = false
        try { engine.patchLiterals(owner, mapOf("Int\$seed" to 1)) } finally { engine.preloadNext = true }
        engine.codeChanged()
        try {
            assertFalse(engine.showAside(preview).out.ok, "enabled 필드가 없는 클래스에 리터럴을 넣었는데 태스크가 만들어졌다")
            val surfaces = RendererSurfaces(engine.renderer).opened()
            val failedOn = surfaces.sharedLoader.value.get(surfaces.manager.value) as com.android.tools.rendering.classloading.ModuleClassLoader
            engine.dropLiterals(listOf(owner))
            engine.codeChanged()
            assertTrue(failedOn.isDisposed, "만들다 실패한 태스크가 공유 로더 참조를 돌려주지 않았다")
        } finally {
            engine.dropLiterals(listOf(owner))
            engine.disposeLive()
        }
        assertTrue(engine.show(preview).out.ok)
    }

    private fun samePixels(one: java.awt.image.BufferedImage, other: java.awt.image.BufferedImage): Boolean =
        samePixels(one.toBitmap(), other.toBitmap())

    private fun samePixels(one: prevue.domain.model.Bitmap, other: prevue.domain.model.Bitmap): Boolean =
        one.width == other.width && one.height == other.height && (0 until one.height step 4).all { y -> (0 until one.width step 4).all { x -> one.pixels[y * one.width + x] == other.pixels[y * other.width + x] } }

    @Test @Order(42) fun `직접 지은 가리키기 트리는 어댑터의 viewInfos 와 노드 · 파일 줄 · 영역이 같다`() = runBlocking {
        assertTrue(uc.tabs.openPreview(PearlFixture.until.path, null, emptyMap(), "test").ok)
        awaitDirectEngine()
        val preview = ws.now.board?.focusCard?.spec ?: ws.now.current!!
        val out = engine.show(preview).written()
        assertTrue(out.ok, out.message?.text)
        val ours = PearlFixture.tree(out.tree!!.asFile()).nodes
        val adapter = engine.shownAdapter()!!
        val getter = adapter.javaClass.methods.single { it.name.startsWith("getViewInfos$") && it.parameterCount == 0 }
        println("[pearl] ${getter.name} (BOM ${System.getProperty("prevue.pearlComposeBom") ?: "fixed"})")
        val theirs = ViewInfoJson.nodes(ViewInfoJson.compose((getter.invoke(adapter) as List<*>).map(::adapterNode)))
        assertTrue(ours.count { it.file == PearlFixture.until.name } > 10, "게으른 목록 칸이 트리에 없다: ${ours.size}")
        assertEquals(theirs, ours)
    }

    @Test @Order(43) fun `포커스하지 않은 카드를 조작하다 갤러리 그림을 그려도 그 카드는 이어서 조작된다`() {
        val detail = forDirectEngine("com.example.pearl.feature.pearl.PearlPreviewsKt.DrinkDetailPreview")
        assertEquals(detail.previewId, ws.now.current!!.previewId)
        val source = File(PearlFixture.board!!.parentFile, "DrinkDetailScreen.kt")
        val chips = "DrinkDetailScreen.kt:" + PearlFixture.lineOf(source, "sweetness.forEachIndexed { i, s -> PearlChip(s, selected = sweet == i, modifier = Modifier.weight(1f), accent = PearlColors.ink, padding = 2.dp) { sweet = i } }")
        val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
        assertTrue(scrolled.moved, "당도 칸까지 굴리지 못했다")
        val bland = sweeten(chips, 1)
        assertTrue(differing(bland, sweeten(chips, 5)) > 1_000, "갤러리를 그리기 전인데 당도를 바꿔도 칸 색이 그대로다")
        File(repo, "build/prevue-gallery").deleteRecursively()
        val tasks = engine.tasksOnLoader
        val front = runBlocking { uc.browserGallery.card(PearlFixture.scroll.path) }!!["front"] as List<*>
        assertTrue(front.isNotEmpty() && engine.tasksOnLoader >= tasks + front.size, "갤러리가 새로 그리지 않았다 — 그림 ${front.size}장 · 태스크 $tasks → ${engine.tasksOnLoader}")
        assertEquals(0, differing(bland, sweeten(chips, 1)), "갤러리 그림 뒤 같은 당도를 눌렀는데 칸이 전과 다르다")
        assertAlive()
    }

    private fun sweeten(chips: String, nth: Int): java.awt.image.BufferedImage {
        val touched = runBlocking { uc.live.touchAt("$chips#$nth", "tap", "test", settle = true) }
        val done = touched as? TouchResult.Settled ?: error("당도 #$nth 을 누르지 못했다 — $touched")
        assertTrue(done.result.ok, done.result.shot.out.message?.text)
        runBlocking { engine.awaitWrites() }
        val img = ImageIO.read(done.result.shot.out.image!!.asFile())
        val chip = done.aim!!.node
        return img.getSubimage(0, chip.top, img.width, chip.bottom - chip.top)
    }

    private fun differing(before: java.awt.image.BufferedImage, after: java.awt.image.BufferedImage): Int =
        (0 until before.height).sumOf { y -> (0 until before.width).count { x -> before.getRGB(x, y) != after.getRGB(x, y) } }

    private fun adapterNode(adapterInfo: Any?): ComposeNode {
        fun call(receiver: Any?, name: String): Any? = receiver?.let { runCatching { it.javaClass.getMethod(name).invoke(it) }.getOrNull() }
        val bounds = call(adapterInfo, "getBounds")
        return ComposeNode(
            call(adapterInfo, "getName")?.toString() ?: "", call(adapterInfo, "getFileName")?.toString() ?: "", call(adapterInfo, "getLineNumber") as? Int ?: -1,
            listOf("getLeft", "getTop", "getRight", "getBottom").map { (call(bounds, it) as? Number)?.toInt() ?: 0 },
            call(call(adapterInfo, "getLocation"), "getPackageHash") as? Int, call(adapterInfo, "getLayoutInfo"),
            (call(adapterInfo, "getChildren") as? List<*>).orEmpty().map(::adapterNode),
        )
    }

    companion object {
        @JvmStatic fun available(): Boolean = PearlFixture.available()
        private const val HEADER_ROW = "Row(Modifier.fillMaxWidth().height(48.dp), verticalAlignment = Alignment.CenterVertically) {"
        private const val HEADER_PADDING_DP = 20
        private const val SETTLE_MS = 1_000L
    }
}
