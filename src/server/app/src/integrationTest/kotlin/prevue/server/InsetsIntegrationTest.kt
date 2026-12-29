package prevue.server

import prevue.server.fake.observedSource
import prevue.infrastructure.bindings.SystemClocks
import android.graphics.Insets
import android.graphics.Rect
import android.view.DisplayCutout
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import java.io.File
import java.nio.file.Files
import kotlin.math.roundToInt
import javax.imageio.ImageIO
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.condition.EnabledIf
import prevue.application.domain.model.AppInsets
import prevue.application.domain.model.CardOverride
import prevue.application.domain.model.ChromeMark
import prevue.application.domain.model.DeviceModel
import prevue.application.domain.model.DeviceOrientation
import prevue.application.domain.model.InsetEdges
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.ScreenSize
import prevue.application.domain.model.SystemUi
import prevue.application.domain.model.ViewNode
import prevue.application.domain.rule.DeviceChrome
import prevue.application.port.LiveSession
import prevue.server.fake.realDispatchers
import prevue.infrastructure.compile.HotCompiler
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.render.ApkWithAssets
import prevue.infrastructure.render.DeviceChromePainter
import prevue.infrastructure.render.LayoutlibSession
import prevue.infrastructure.render.LayoutlibInsets
import prevue.infrastructure.render.RenderEngine

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
internal abstract class InsetsRenderChecks(
    private val devicePostures: List<ScreenSize.Device>,
    private val menuPostures: List<ScreenSize.Device>,
    private val detailPostures: List<ScreenSize.Device>,
) {
    private val out = Files.createTempDirectory("prevue-insets").toFile()
    protected lateinit var engine: RenderEngine
        private set
    private lateinit var compiler: HotCompiler
    protected lateinit var preview: PreviewSpec
        private set
    private val appInsets = AppInsets(
        statusBars = InsetEdges(top = 37.0), navigationBars = InsetEdges(bottom = 15.0), captionBar = InsetEdges(top = 3.0),
        displayCutout = InsetEdges(left = 7.0), systemOverlays = InsetEdges(right = 9.0),
    )

    protected abstract fun warmup(): Pair<ClasspathSpec, ClasspathSpec>

    @BeforeAll fun up() = runBlocking {
        val (home, app) = warmup()
        val overlay = File(out, "overlay")
        val (spec, _) = ClasspathSpec.forRender(home, app, overlay)
        val source = File(out, "InsetProbe.kt").apply { writeText(InsetsRenderChecks::class.java.getResource("/InsetProbe.kt.txt")!!.readText()) }
        compiler = PearlFixture.hotCompiler(home, overlay)
        val compiled = compiler.compile(home.project, listOf(source))
        assertTrue(compiled.ok, compiled.messages)
        val resourceApk = ApkWithAssets.of(File(spec.resourceApkPath), spec.assetsDirs.map(::File), File(out, "apk"))
        engine = RenderEngine(SystemClocks.monotonic, spec, PearlFixture.layoutlib()!!, out, realDispatchers, resourceApk)
        val base = PreviewSpec("com.example.pearl.feature.pearl.InsetProbeKt.InsetProbe", "InsetProbe", mapOf("showSystemUi" to "true"), source.observedSource().id, 0)
        preview = ScreenSize.Device(DeviceModel.GALAXY_S26).applyTo(base)
    }

    @AfterAll fun down() {
        runCatching { runBlocking { engine.close() } }
        runCatching { compiler.close() }
        out.deleteRecursively()
    }

    @Test fun `기기 없는 showSystemUi 카드는 첫 정지 그림과 첫 라이브 그림에서 컴포지션 읽기가 상태바 높이이고 inset 패딩과 같다`() = runBlocking {
        val common = preview.copy(params = mapOf("showSystemUi" to "true"))
        for (interactive in listOf(false, true)) {
            val handle = engine.open(common, interactive, ownLoader = false)
            assertTrue(handle.opened.out.ok, handle.opened.out.message?.text)
            val raw = reads(handle)
            val status = raw.getValue("status").split(",").map(String::toInt)
            val nav = raw.getValue("nav").split(",").map(String::toInt)
            val bars = decorations(session())
            val statusBar = checkNotNull(bars.firstOrNull { it.startsWith("com.android.layoutlib.bridge.bars.StatusBar:") }) { bars.toString() }
                .substringAfter(':').split(",").map(String::toInt)
            assertEquals(statusBar[3] - statusBar[1], status[1], bars.toString())
            assertTrue(nav[3] > 0, raw.toString())
            assertEquals("0,${status[1]},0,${nav[3]}", raw.getValue("system"))
            assertIgnoringVisibility(raw)
            bounds(handle, status[1], nav[3])
            assertTrue(bars.any { it.endsWith(",${View.VISIBLE}") })
            handle.close()
        }
    }

    @Test fun `시스템 UI 를 켠 세션은 세로와 가로로 크기를 바꿔도 앱이 바 인셋을 그대로 읽는다`() = runBlocking {
        val portrait = ScreenSize.Dp(360, 780).applyTo(preview.copy(params = mapOf("showSystemUi" to "true")))
        val handle = engine.open(portrait, interactive = true, ownLoader = false)
        try {
            assertTrue(handle.opened.out.ok, handle.opened.out.message?.text)
            val before = reads(handle)
            assertTrue(before.getValue("nav").split(",")[3].toInt() > 0, before.toString())
            for ((width, height) in listOf(780 to 360, 360 to 780)) {
                assertTrue(handle.resize(ScreenSize.Dp(width, height).applyTo(portrait), width, height))
                repeat(3) { handle.tick(forceImage = true) }
                val after = reads(handle)
                for (key in listOf("status", "nav", "system")) assertEquals(before.getValue(key), after.getValue(key), "${width}x$height $key")
            }
        } finally {
            handle.close()
        }
    }

    @Test fun `첫 정지 그림과 첫 라이브 그림에서 컴포지션 읽기와 중첩 패딩이 전달값을 사용한다`() = runBlocking {
        for (interactive in listOf(false, true)) {
            val sized = CardOverride(preview.previewId, ScreenSize.Device(DeviceModel.GALAXY_S26), SystemUi.ON)
            val on = engine.open(sized.applyTo(preview).copy(appInsets = appInsets), interactive, ownLoader = false)
            assertTrue(on.opened.out.ok, on.opened.out.message?.text)
            val raw = reads(on)
            assertEquals("0,111,0,0", raw.getValue("status"))
            assertEquals("0,0,0,45", raw.getValue("nav"))
            assertEquals("0,9,0,0", raw.getValue("caption"))
            assertEquals("0,111,27,45", raw.getValue("system"))
            assertEquals("21,0,0,0", raw.getValue("cutout"))
            assertEquals("21,111,27,45", raw.getValue("drawing"))
            assertIgnoringVisibility(raw)
            bounds(on, 111, 45, right = 27)
            val bare = box(on, "bare")
            val bars = decorations(session())
            val onImage = ImageIO.read(on.opened.written().image!!.asFile())
            val paddedTop = box(on, "padded")[1]
            on.close()

            val off = engine.open(sized.applyTo(preview).copy(appInsets = AppInsets.NONE), interactive, ownLoader = false)
            assertTrue(off.opened.out.ok, off.opened.out.message?.text)
            for (key in listOf("status", "nav", "caption", "system", "cutout", "drawing")) assertEquals("0,0,0,0", reads(off).getValue(key), key)
            assertIgnoringVisibility(reads(off))
            bounds(off, 0, 0)
            assertEquals(bare, box(off, "bare"))
            assertEquals(bars, decorations(session()))
            assertEquals(0, off.semantics().first { it.semantics.contentDescription?.startsWith("status=") == true }.top)
            val offImage = ImageIO.read(off.opened.written().image!!.asFile())
            assertEquals(0xffffff, onImage.getRGB(540, 1) and 0xffffff)
            assertEquals(onImage.getRGB(540, 1), offImage.getRGB(540, 1))
            assertNotEquals(onImage.getRGB(500, paddedTop + 1), offImage.getRGB(500, paddedTop + 1))
            for (y in bare[1] until bare[3]) for (x in bare[0] until bare[2]) assertEquals(onImage.getRGB(x, y), offImage.getRGB(x, y))
            off.close()
        }
    }

    @Test fun `시스템 바와 컷아웃만 전환하면 비영 IME 제스처와 탭 영역은 남고 파생값이 맞는다`() = runBlocking {
        for (interactive in listOf(false, true)) {
            for (override in listOf(appInsets, AppInsets.NONE)) {
                val adjusted = engine.open(preview.copy(appInsets = override), interactive, ownLoader = false)
                assertTrue(adjusted.opened.out.ok, adjusted.opened.out.message?.text)
                val session = session()
                var native: Insets? = null
                val root = session.viewRoot()!!
                session.onSession {
                    val layout = layout(root)!!
                    val probe = View(layout.context).apply {
                        setOnApplyWindowInsetsListener { _, delivered ->
                            native = delivered.getInsets(WindowInsets.Type.systemBars())
                            delivered
                        }
                    }
                    layout.addView(probe, 0, ViewGroup.LayoutParams(0, 0))
                    layout.dispatchApplyWindowInsets(sentinels())
                    layout.requestLayout()
                }
                repeat(3) { adjusted.tick(forceImage = true) }
                val values = reads(adjusted)
                assertEquals("0,0,0,240", values.getValue("ime"))
                assertEquals("12,0,15,60", values.getValue("gestures"))
                assertEquals("0,0,0,30", values.getValue("mandatory"))
                assertEquals("0,0,0,18", values.getValue("tappable"))
                val on = override != AppInsets.NONE
                assertEquals(if (on) Insets.of(0, 111, 27, 45) else Insets.NONE, native)
                assertEquals(if (on) "0,111,27,45" else "0,0,0,0", values.getValue("system"))
                assertEquals(if (on) "21,0,0,0" else "0,0,0,0", values.getValue("cutout"))
                assertEquals(if (on) "21,111,27,240" else "0,0,0,240", values.getValue("drawing"))
                assertEquals(if (on) "21,111,27,240" else "12,0,15,240", values.getValue("content"))
                assertIgnoringVisibility(values)
                adjusted.close()
            }
        }
    }

    @Test fun `대표 자세에서 앱 인셋을 전달하고 렌더러 바를 숨긴다`() = runBlocking {
        for (device in devicePostures) {
            var shownBars: List<String>? = null
            val withDeviceInsets = CardOverride(preview.previewId, device).applyTo(preview)
            for (spec in compared(withDeviceInsets).distinctBy { it.appInsets }) {
                val choice = if (spec.appInsets == AppInsets.NONE) "zero" else "device"
                val handle = engine.open(spec, interactive = true, ownLoader = false)
                assertTrue(handle.opened.out.ok, "${device.key} $choice: ${handle.opened.out.message}")
                val values = reads(handle)
                val density = session().viewRoot()!!.context.resources.displayMetrics.density
                assertEquals(device.dpi / 160f, density, "${device.key} 렌더 밀도는 스펙 dpi 그대로")
                fun pixels(edges: InsetEdges) = listOf(edges.left, edges.top, edges.right, edges.bottom)
                    .joinToString(",") { (it * density).roundToInt().toString() }
                val expected = spec.appInsets!!
                assertEquals(pixels(expected.statusBars), values.getValue("status"), device.key)
                assertEquals(pixels(expected.navigationBars), values.getValue("nav"), device.key)
                assertEquals(pixels(expected.displayCutout), values.getValue("cutout"), device.key)
                assertEquals(0, handle.semantics().first { it.semantics.contentDescription?.startsWith("status=") == true }.top, device.key)
                val safe = values.getValue("drawing").split(',').map(String::toInt)
                val outer = box(handle, "safeOuter")
                val inner = box(handle, "safeInner")
                assertEquals(listOf(outer[0] + safe[0], outer[1] + safe[1], outer[2] - safe[2], outer[3] - safe[3]), inner, device.key)
                assertEquals(inner, box(handle, "safeNested"), device.key)
                val bars = decorations(session())
                assertTrue(bars.all { it.endsWith(",${View.INVISIBLE}") }, device.key)
                if (shownBars == null) shownBars = bars else assertEquals(shownBars, bars, device.key)
                assertIgnoringVisibility(values)
                handle.close()
            }
        }
    }

    @Test fun `Pearl 메뉴는 안전 영역 안에 놓이고 배경은 화면 끝까지 유지한다`() = runBlocking {
        val menu = preview.copy(fqn = "com.example.pearl.feature.pearl.AdaptivePreviewsKt.AdaptivePearlPreview", previewId = "PearlInsets")
        for (device in menuPostures) {
            val grids = mutableListOf<ViewNode>()
            val titles = mutableListOf<ViewNode>()
            val backgrounds = mutableListOf<Int>()
            for (spec in compared(CardOverride(menu.previewId, device).applyTo(menu))) {
                val handle = engine.open(spec, interactive = true, ownLoader = false)
                assertTrue(handle.opened.out.ok, handle.opened.out.message?.text)
                val nodes = handle.look().tree.nodes
                grids += nodes.single { it.name == "LazyVerticalGrid" }
                titles += nodes.filter { it.name == "Text" && it.file.endsWith("FilterScreen.kt") }.minBy { it.top }
                backgrounds += ImageIO.read(handle.opened.written().image!!.asFile()).getRGB(0, 0)
                handle.close()
            }
            val (on, off) = grids
            val area = device.insetProfile.safeArea!!
            val density = device.dpi / 160.0
            val titleGap = (24 * density).roundToInt()
            assertEquals((area.top * density).roundToInt() + titleGap, titles[0].top, device.key)
            assertEquals(titleGap, titles[1].top, device.key)
            if (area.top > 0) assertTrue(on.top > off.top, device.key) else assertEquals(on.top, off.top, device.key)
            if (area.left > 0) assertTrue(on.left > off.left, device.key) else assertEquals(on.left, off.left, device.key)
            if (area.right > 0) assertTrue(on.right < off.right, device.key) else assertEquals(on.right, off.right, device.key)
            assertTrue(on.bottom < off.bottom, device.key)
            assertEquals(backgrounds[0], backgrounds[1], device.key)
        }
    }

    @Test fun `Pearl 상세의 조작부는 안전 영역을 피하고 컵 무대는 힌지에 남는다`() = runBlocking {
        val detail = preview.copy(fqn = "com.example.pearl.feature.pearl.PearlPreviewsKt.DrinkDetailPreview", previewId = "PearlDetailInsets")
        for (device in detailPostures) {
            val buttons = mutableListOf<ViewNode>()
            val backs = mutableListOf<ViewNode>()
            val pictures = mutableListOf<java.awt.image.BufferedImage>()
            for (spec in compared(CardOverride(detail.previewId, device).applyTo(detail))) {
                val handle = engine.open(spec, interactive = true, ownLoader = false)
                assertTrue(handle.opened.out.ok, handle.opened.out.message?.text)
                val nodes = handle.look().tree.nodes
                buttons += nodes.singleOrNull { it.name == "PearlButton" } ?: error("${device.key} purchase node: ${nodes.filter { "Button" in it.name }.map { it.name to it.file }}")
                backs += nodes.singleOrNull { it.name == "BackButton" } ?: error("${device.key} back node: ${nodes.filter { "Button" in it.name }.map { it.name to it.file }}")
                pictures += ImageIO.read(handle.opened.written().image!!.asFile())
                handle.close()
            }
            val area = device.insetProfile.safeArea!!
            val density = device.dpi / 160.0
            val (on, off) = buttons
            assertEquals((area.right * density).roundToInt(), off.right - on.right, device.key)
            assertEquals((area.bottom * density).roundToInt(), off.bottom - on.bottom, device.key)
            val (backOn, backOff) = backs
            assertEquals((area.left * density).roundToInt(), backOn.left - backOff.left, device.key)
            assertEquals((area.top * density).roundToInt(), backOn.top - backOff.top, device.key)
            assertEquals(pictures[0].width, pictures[1].width, device.key)
            assertEquals(pictures[0].height, pictures[1].height, device.key)
            if (device.widthDp >= 600) {
                val x = pictures[0].width / 2 - 2
                val y = pictures[0].height / 2
                assertEquals(pictures[0].getRGB(x, y), pictures[1].getRGB(x, y), device.key)
            }
        }
    }

    private fun sentinels(): WindowInsets = WindowInsets.Builder()
        .setDisplayCutout(DisplayCutout(Insets.of(21, 0, 0, 0), Rect(0, 0, 21, 30), null, null, null, Insets.of(3, 0, 0, 0)))
        .setInsets(WindowInsets.Type.ime(), Insets.of(0, 0, 0, 240))
        .setInsets(WindowInsets.Type.systemGestures(), Insets.of(12, 0, 15, 60))
        .setInsets(WindowInsets.Type.mandatorySystemGestures(), Insets.of(0, 0, 0, 30))
        .setInsets(WindowInsets.Type.tappableElement(), Insets.of(0, 0, 0, 18))
        .setInsets(WindowInsets.Type.systemOverlays(), Insets.of(0, 0, 33, 0))
        .setVisible(WindowInsets.Type.all(), true)
        .build()

    private fun assertIgnoringVisibility(values: Map<String, String>) {
        for (key in listOf("status", "nav", "system")) assertEquals(values.getValue(key), values.getValue("${key}Ignoring"))
    }

    protected fun session(): LayoutlibSession =
        RenderEngine::class.java.getDeclaredField("live").apply { isAccessible = true }.get(engine) as LayoutlibSession


    protected fun layout(v: View): com.android.layoutlib.bridge.impl.Layout? {
        if (v is com.android.layoutlib.bridge.impl.Layout) return v
        if (v is ViewGroup) for (i in 0 until v.childCount) layout(v.getChildAt(i))?.let { return it }
        return null
    }

    protected fun PreviewSpec.zeroed(): PreviewSpec = copy(appInsets = AppInsets.NONE)

    protected fun compared(spec: PreviewSpec): List<PreviewSpec> = listOf(spec, spec.zeroed())

    protected fun reads(handle: LiveSession): Map<String, String> = handle.semantics().mapNotNull {
        it.semantics.contentDescription?.takeIf { "=" in it }?.let { it.substringBefore('=') to it.substringAfter('=') }
    }.toMap()

    private fun box(handle: LiveSession, name: String): List<Int> = handle.semantics().first { it.semantics.contentDescription == name }
        .let { listOf(it.left, it.top, it.right, it.bottom) }

    private fun bounds(handle: LiveSession, status: Int, nav: Int, right: Int = 0) {
        val outer = box(handle, "padded")
        val inner = box(handle, "nested")
        assertEquals(listOf(0, outer[1] + status, 1080 - right, outer[3] - nav), inner)
        assertEquals(0, outer[0])
        assertEquals(1080, outer[2])
    }

    protected fun decorations(session: LayoutlibSession): List<String> {
        val result = mutableListOf<String>()
        fun visit(v: View) {
            if (v.javaClass.name.startsWith("com.android.layoutlib.bridge.bars.")) {
                result += "${v.javaClass.name}:${v.left},${v.top},${v.right},${v.bottom},${v.visibility}"
            }
            else if (v is ViewGroup) for (i in 0 until v.childCount) visit(v.getChildAt(i))
        }
        val root = session.viewRoot()!!
        session.onSession { visit(root) }
        assertTrue(result.isNotEmpty())
        return result
    }

}

private val duoCoverLeft = ScreenSize.Device(DeviceModel.IPHONE_DUO, folded = true, orientation = DeviceOrientation.LANDSCAPE_LEFT)
private val duoInnerRight = ScreenSize.Device(DeviceModel.IPHONE_DUO, orientation = DeviceOrientation.LANDSCAPE_RIGHT)

@EnabledIf("prevue.server.InsetsIntegrationTest#available")
internal class InsetsIntegrationTest : InsetsRenderChecks(
    devicePostures = listOf(
        ScreenSize.Device(DeviceModel.GALAXY_S26),
        ScreenSize.Device(DeviceModel.GALAXY_S26_ULTRA, orientation = DeviceOrientation.LANDSCAPE_LEFT),
        ScreenSize.Device(DeviceModel.IPHONE_SE_3RD_GENERATION, orientation = DeviceOrientation.LANDSCAPE_RIGHT),
        ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8, orientation = DeviceOrientation.LANDSCAPE_RIGHT),
        duoCoverLeft,
        duoInnerRight,
    ),
    menuPostures = listOf(ScreenSize.Device(DeviceModel.GALAXY_S26), duoCoverLeft, duoInnerRight),
    detailPostures = listOf(ScreenSize.Device(DeviceModel.IPHONE_17), duoCoverLeft, duoInnerRight),
) {
    override fun warmup(): Pair<ClasspathSpec, ClasspathSpec> = PearlFixture.warmup()

    @Test fun `기기 PNG와 라이브 프레임에 그 기기의 바와 카메라를 굽고 크기는 화면 그대로다`() = runBlocking {
        val postures = listOf(
            ScreenSize.Device(DeviceModel.IPHONE_17), ScreenSize.Device(DeviceModel.IPHONE_DUO), ScreenSize.Device(DeviceModel.PIXEL_9),
            ScreenSize.Device(DeviceModel.GALAXY_Z_FLIP8, folded = true), ScreenSize.Device(DeviceModel.GALAXY_S26, orientation = DeviceOrientation.LANDSCAPE_LEFT),
        )
        for (device in postures) {
            val chrome = DeviceChrome.of(device)
            val handle = engine.open(CardOverride(preview.previewId, device).applyTo(preview), interactive = true, ownLoader = false)
            assertTrue(handle.opened.out.ok, "${device.key}: ${handle.opened.out.message}")
            val png = ImageIO.read(handle.opened.written().image!!.asFile())
            val frame = handle.tick(forceImage = true).image!!
            assertEquals(listOf(device.widthPx, device.heightPx), listOf(png.width, png.height), "${device.key} PNG 크기는 기기 화면")
            val k = png.width / device.widthDp
            fun px(x: Double, y: Double) = png.getRGB((x * k).toInt(), (y * k).toInt())
            fun live(x: Double, y: Double) = (x * k).toInt().let { fx -> frame.pixels[(y * k).toInt() * frame.width + fx] }
            chrome.cameras.map { it.box }.forEach { cam ->
                assertEquals(0xff050505.toInt(), px(cam.x + cam.w / 2, cam.y + cam.h / 2), "${device.key} PNG 카메라")
                assertEquals(0x050505, live(cam.x + cam.w / 2, cam.y + cam.h / 2) and 0xffffff, "${device.key} 라이브 카메라")
            }
            val dark = 0xff000000.toInt()
            chrome.marks.filterIsInstance<ChromeMark.Handle>().forEach { h ->
                assertEquals(dark, px(h.box.x + h.box.w / 2, h.box.y + h.box.h / 2), "${device.key} 흰 바탕 위 핸들은 어두운 글자색")
            }
            chrome.marks.filterIsInstance<ChromeMark.DuoIndicator>().forEach { d ->
                assertEquals(dark, px(d.x, d.y + 5), "${device.key} 흰 바탕 위 Duo 상태 표시는 어두운 글자색")
            }
            if (chrome.radius[0] > 0) assertEquals(0, png.getRGB(0, 0) ushr 24, "${device.key} 둥근 화면 모서리 밖은 비어 있다")
            handle.close()
        }
    }

    @Test fun `기기 없는 크기의 PNG에는 아무것도 굽지 않는다`() = runBlocking {
        for (spec in listOf(ScreenSize.Dp(360, 780).applyTo(preview), preview.copy(params = mapOf("showSystemUi" to "true")))) {
            assertNull(DeviceChromePainter.layoutOf(spec), spec.params.toString())
            val handle = engine.open(spec, interactive = false, ownLoader = false)
            assertTrue(handle.opened.out.ok, handle.opened.out.message?.text)
            assertEquals(0xff, ImageIO.read(handle.opened.written().image!!.asFile()).getRGB(0, 0) ushr 24, "모서리를 비우지 않는다")
            handle.close()
        }
    }

    @Test fun `기기 없는 크기는 렌더러 바를 그대로 그린다`() = runBlocking {
        val handle = engine.open(ScreenSize.Dp(360, 780).applyTo(preview), interactive = true, ownLoader = false)
        assertTrue(handle.opened.out.ok, handle.opened.out.message?.text)
        assertTrue(decorations(session()).any { it.endsWith(",${View.VISIBLE}") })
        handle.close()
    }

    @Test fun `iOS safe area를 종류별로 나눠 전달하고 영 입력과 같은 바 표시를 유지한다`() = runBlocking {
        val size = ScreenSize.Device(DeviceModel.IPHONE_17)
        val card = CardOverride(preview.previewId, size)
        val on = engine.open(card.applyTo(preview), interactive = true, ownLoader = false)
        assertTrue(on.opened.out.ok, on.opened.out.message?.text)
        assertEquals("0,186,0,0", reads(on).getValue("status"))
        assertEquals("0,0,0,102", reads(on).getValue("nav"))
        val bars = decorations(session())
        on.close()
        val off = engine.open(card.applyTo(preview).zeroed(), interactive = true, ownLoader = false)
        assertTrue(off.opened.out.ok, off.opened.out.message?.text)
        assertEquals("0,0,0,0", reads(off).getValue("system"))
        assertEquals("0,0,0,0", reads(off).getValue("cutout"))
        assertEquals(bars, decorations(session()))
        off.close()
    }

    @Test fun `렌더러 단계에 없는 dpi도 요청한 밀도로 그린다`() = runBlocking {
        for (dpi in listOf(450, 390)) {
            val spec = preview.copy(params = preview.params + ("device" to "spec:width=1080px,height=2340px,dpi=$dpi"))
            val handle = engine.open(spec, interactive = true, ownLoader = false)
            assertTrue(handle.opened.out.ok, handle.opened.out.message?.text)
            assertEquals(dpi / 160f, session().viewRoot()!!.context.resources.displayMetrics.density, "dpi=$dpi")
            handle.close()
        }
    }

    @Test fun `바를 숨긴 단계 밖 dpi 기기도 스펙의 dp 크기로 그린다`() = runBlocking {
        val hidden = preview.copy(params = emptyMap())
        for (model in listOf(DeviceModel.PIXEL_9_PRO_FOLD)) {
            val device = ScreenSize.Device(model)
            val handle = engine.open(device.applyTo(hidden), interactive = true, ownLoader = false)
            assertTrue(handle.opened.out.ok, handle.opened.out.message?.text)
            val root = session().viewRoot()!!
            val density = root.context.resources.displayMetrics.density
            assertEquals(device.dpi / 160f, density, model.id)
            assertEquals(device.widthDp, root.width / density.toDouble(), 1.0, "${model.id} 폭 dp")
            assertEquals(device.heightDp, root.height / density.toDouble(), 1.0, "${model.id} 높이 dp")
            handle.close()
        }
    }

    @Test fun `직접 쓴 widthDp와 단계 밖 dpi도 요청한 dp 크기로 그린다`() = runBlocking {
        for (dpi in listOf(450, 390)) {
            val spec = preview.copy(params = mapOf("device" to "spec:width=1080px,height=2340px,dpi=$dpi", "widthDp" to "360", "heightDp" to "780"))
            val handle = engine.open(spec, interactive = true, ownLoader = false)
            assertTrue(handle.opened.out.ok, handle.opened.out.message?.text)
            val root = session().viewRoot()!!
            val density = root.context.resources.displayMetrics.density
            assertEquals(dpi / 160f, density, "dpi=$dpi")
            assertEquals("360x780", "${(root.width / density).roundToInt()}x${(root.height / density).roundToInt()}", "dpi=$dpi")
            handle.close()
        }
    }

    @Test fun `공개 API로 얻은 세션 루트는 창에 붙은 맨 위 뷰다`() = runBlocking {
        val handle = engine.open(preview, interactive = true, ownLoader = false)
        assertTrue(handle.opened.out.ok, handle.opened.out.message?.text)
        val session = session()
        val root = session.viewRoot()!!
        session.onSession {
            assertTrue(root.viewRootImpl != null)
            assertFalse(root.parent is View)
            assertTrue(layout(root) != null)
        }
        handle.close()
    }

    @Test fun `인셋을 적용할 레이아웃이 없으면 실패하고 앱 렌더 실패는 성공 그림을 내지 않는다`() = runBlocking {
        val card = CardOverride(preview.previewId, ScreenSize.Device(DeviceModel.IPHONE_DUO, folded = true))
        val handle = engine.open(card.applyTo(preview), interactive = true, ownLoader = false)
        assertTrue(handle.opened.out.ok)
        val session = session()
        val root = session.viewRoot()!!
        session.onSession {
            val empty = android.widget.FrameLayout(root.context)
            assertThrows<IllegalStateException> { LayoutlibInsets.apply(empty, AppInsets.NONE) }
        }
        handle.close()
        val failure = preview.copy(fqn = "com.example.pearl.feature.pearl.InsetProbeKt.InsetFailure", previewId = "InsetFailure")
        for (spec in compared(card.applyTo(failure))) {
            val result = engine.open(spec, interactive = true, ownLoader = false)
            assertFalse(result.opened.out.ok)
            assertNull(result.opened.written().image)
            assertTrue(result.opened.out.message!!.text.contains("system UI render failure probe"), result.opened.out.message!!.text)
            result.close()
            val aside = engine.showAside(spec, tree = false).out
            assertFalse(aside.ok, "트리를 쓰지 않는 옆 그림이 앱 오류를 성공으로 냈다")
            assertTrue(aside.message!!.text.contains("system UI render failure probe"), aside.message!!.text)
        }
    }

    companion object {
        @JvmStatic fun available() = PearlFixture.available()
    }
}

@EnabledIf("prevue.server.KmpRenderIntegrationTest#available")
internal class KmpInsetsIntegrationTest : InsetsRenderChecks(
    devicePostures = listOf(duoInnerRight),
    menuPostures = listOf(duoInnerRight),
    detailPostures = listOf(duoInnerRight),
) {
    override fun warmup(): Pair<ClasspathSpec, ClasspathSpec> {
        val json = PearlFixture.warmupJson(PearlKmpFixture.app, variant = "debug")
        val app = PearlFixture.dumpOf(json)
        return app.dependency(":feature:pearl") to app
    }
}
