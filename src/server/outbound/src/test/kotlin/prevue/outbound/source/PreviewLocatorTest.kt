package prevue.outbound.source

import java.io.File
import java.nio.file.Files
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class PreviewLocatorTest {
    private val classPath = System.getProperty("java.class.path").split(File.pathSeparator)
    private val screens = File("src/test/kotlin/prevue/fixture/preview/Screens.kt")
    private val legacy = File("src/test/kotlin/prevue/fixture/preview/Legacy.kt")
    private val workDir = lazy { Files.createTempDirectory("prevue-src").toFile() }
    private val compiled by lazy { screensAt("old", 1_000L) }

    private fun screensAt(dir: String, mtime: Long, source: File = screens): File =
        source.copyTo(File(workDir.value, "$dir/${source.name}")).also { check(it.setLastModified(mtime)) { "mtime을 못 찍었다: $it" } }

    @AfterEach fun tearDown() { if (workDir.isInitialized()) workDir.value.deleteRecursively() }

    private fun previews(file: File = compiled, multi: MultiPreview = MultiPreview(classPath)) =
        PreviewLocator.fromFile(file, multi).groupBy({ it.fqn.substringAfterLast('.') }, { it.params })

    @Test fun `직접 단 Preview 의 상수 참조는 클래스 파일에 접힌 값으로 읽는다`() {
        assertEquals(
            listOf(
                mapOf("name" to "Post screen navrail", "device" to "id:pixel_c"),
                mapOf("name" to "Post screen navrail (dark)", "uiMode" to "33", "device" to "id:pixel_c"),
            ),
            previews()["NavRail"],
        )
    }

    @Test fun `클래스 파일이 소스보다 오래됐으면 소스의 리터럴로 읽는다 — 저장 뒤 컴파일 전`() {
        val copy = screensAt("new", System.currentTimeMillis() + 86_400_000)
        assertEquals(
            listOf(mapOf("name" to "Post screen navrail"), mapOf("name" to "Post screen navrail (dark)", "uiMode" to "33")),
            previews(copy)["NavRail"],
        )
    }

    @Test fun `같은 내용을 다시 쓰면 기기 상수를 유지하고 시각을 되돌린 실제 편집은 소스로 읽는다`() {
        val source = screensAt("same", System.currentTimeMillis() + 86_400_000)
        val classes = classPath.map(::File).first { File(it, "prevue/fixture/preview/ScreensKt.class").isFile }
        val marker = File(workDir.value, "output.jar").apply { writeText("v1") }
        val stamp = Files.getLastModifiedTime(marker.toPath()).to(java.util.concurrent.TimeUnit.NANOSECONDS).toString()
        val output = PreparedOutput(classes, marker, stamp, mapOf(source.canonicalPath to source.sourceFingerprint()!!))
        val fingerprints = SourceFingerprints(File(workDir.value, "overlay"), listOf(output))
        val multi = MultiPreview(classPath, fingerprints)
        fun device() = previews(source, multi).getValue("NavRail").first()["device"]
        assertEquals("id:pixel_c", device())
        source.writeText(source.readText().replace("Devices.PIXEL_C", "\"new\""))
        check(source.setLastModified(1_000))
        assertEquals("new", device())
        source.writeText(screens.readText())
        check(source.setLastModified(System.currentTimeMillis() + 86_400_000))
        check(marker.setLastModified(1_000))
        assertEquals(null, device())
    }

    @Test fun `오버레이 지문은 해당 클래스만 증명하며 발행을 거두면 빌드 기록을 다시 본다`() {
        val file = screensAt("overlay-source", System.currentTimeMillis() + 86_400_000)
        val overlay = File(workDir.value, "overlay")
        val path = "prevue/fixture/preview/ScreensKt.class"
        classPath.map { File(it, path) }.first { it.isFile }.copyTo(File(overlay, path))
        val hashes = SourceFingerprints(overlay, emptyList())
        val multi = MultiPreview(listOf(overlay.path) + classPath, hashes)
        fun device() = previews(file, multi).getValue("NavRail").first()["device"]
        hashes.publish(mapOf(file.canonicalPath to file.sourceFingerprint()!!))
        assertEquals("id:pixel_c", device())
        hashes.publish(mapOf(file.canonicalPath to ""))
        assertEquals(null, device())
        hashes.publish(emptyMap())
        assertEquals(null, device())
    }

    @Test fun `직접 만든 멀티프리뷰를 푼다`() {
        assertEquals(
            listOf(mapOf("name" to "Day", "fontScale" to "1.0"), mapOf("name" to "Night", "uiMode" to "32", "fontScale" to "1.0")),
            previews()["Home"],
        )
    }

    @Test fun `Preview 와 멀티프리뷰를 함께 단 멀티프리뷰는 각자 펼친다`() {
        assertEquals(
            listOf("dark theme", "large font", "phone", "small font", "tablet"),
            previews()["Card"]!!.map { it.getValue("name") }.sorted(),
        )
    }

    @Test fun `한 함수에 멀티프리뷰 둘 · Preview 하나짜리 멀티프리뷰`() {
        assertEquals(
            listOf(
                mapOf("name" to "Light", "device" to "spec:width=891dp,height=411dp"),
                mapOf("name" to "Dark", "uiMode" to "33", "device" to "spec:width=891dp,height=411dp"),
                mapOf("name" to "Tall", "heightDp" to "1200"),
            ),
            previews()["Both"],
        )
    }

    @Test fun `별칭으로 import 한 Preview 도 Preview 다`() {
        assertEquals(listOf(mapOf("name" to "aliased", "widthDp" to "200")), previews()["Aliased"])
    }

    @Test fun `레거시 JetBrains Preview 를 직접 단 함수는 클래스 파일에 접힌 상수로 읽는다`() {
        assertEquals(
            listOf(mapOf("name" to "legacy wide", "widthDp" to "600"), mapOf("name" to "legacy tall", "heightDp" to "1200")),
            previews(screensAt("legacy", 1_000L, legacy))["LegacyDirect"],
        )
    }

    @Test fun `레거시 JetBrains Preview 로 만든 멀티프리뷰를 푼다`() {
        assertEquals(
            listOf(mapOf("name" to "legacy light"), mapOf("name" to "legacy dark", "showBackground" to "true")),
            previews(screensAt("legacy", 1_000L, legacy))["LegacyMulti"],
        )
    }

    @Test fun `별칭으로 import 한 레거시 JetBrains Preview 도 Preview 다`() {
        assertEquals(listOf(mapOf("name" to "legacy aliased")), previews(screensAt("legacy", 1_000L, legacy))["LegacyAliased"])
    }

    @Test fun `멀티프리뷰 선언이 오버레이에서 바뀌면 다음 읽기에 맞는다`() {
        val overlay = Files.createTempDirectory("prevue-overlay").toFile()
        val multi = MultiPreview(listOf(overlay.path) + classPath)
        val dayNight = "prevue.fixture.preview.DayNight"
        assertEquals(2, multi.expand(dayNight).size)
        val tall = classPath.map { File(it, "prevue/fixture/preview/Tall.class") }.first { it.isFile }
        val target = File(overlay, "prevue/fixture/preview/DayNight.class").apply { parentFile.mkdirs() }
        tall.copyTo(target)
        assertEquals(listOf(mapOf("name" to "Tall", "heightDp" to "1200")), multi.expand(dayNight))
        target.delete()
        assertEquals(2, multi.expand(dayNight).size)
        overlay.deleteRecursively()
    }

    @Test fun `클래스 파일 없이 소스만으로 — 파사드 · 장마다 id · 제공자 · 끼어든 선언`() {
        val dir = Files.createTempDirectory("prevue-src").toFile()
        val file = File(dir, "gallery.kt").apply {
            writeText(
                """
                @file:JvmName("Gallery")
                package demo.ui

                import androidx.compose.ui.tooling.preview.Preview
                import androidx.compose.ui.tooling.preview.PreviewParameter
                import demo.data.Users as People

                @Preview(name = "a", widthDp = 200)
                @Preview(name = "b", device = Devices.PIXEL_4)
                @Composable
                fun Grid(@PreviewParameter(People::class, limit = 2) user: User, onClick: () -> Unit, label: String = "x, y") {}

                @Preview
                val notAFunction = 1

                fun after() {}

                @Preview
                @Composable
                private fun Single(@PreviewParameter(provider = demo.data.Fqn::class) x: X) {}
                """.trimIndent(),
            )
        }
        try {
            val specs = PreviewLocator.fromFile(file)
            assertEquals(listOf("demo.ui.Gallery.Grid", "demo.ui.Gallery.Grid", "demo.ui.Gallery.Single"), specs.map { it.fqn })
            assertEquals(listOf("Grid", "Grid_1", "Single"), specs.map { it.previewId })
            assertEquals(listOf(0, 1, 2), specs.map { it.index })
            assertEquals(listOf(mapOf("name" to "a", "widthDp" to "200"), mapOf("name" to "b"), emptyMap()), specs.map { it.params })
            assertEquals(listOf(mapOf("provider" to "demo.data.Users", "limit" to "2")), specs[0].methodParams)
            assertEquals(listOf(mapOf("provider" to "demo.data.Fqn")), specs[2].methodParams)
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test fun `중첩 클래스 제공자는 binary name 으로 푼다`() {
        val imports = mapOf("Outer" to "demo.data.Outer", "Deep" to "demo.data.Outer.Deep", "Other" to "demo.data.Other")
        fun name(p: String) = PreviewLocator.methodParams("@PreviewParameter($p::class) x: X", imports, "demo.ui").single()["provider"]
        assertEquals("demo.ui.Local\$Inner", name("Local.Inner"))
        assertEquals("demo.data.Outer\$Inner", name("Outer.Inner"))
        assertEquals("demo.data.Outer\$Deep", name("Deep"))
        assertEquals("demo.data.Outer\$Mid\$Inner", name("demo.data.Outer.Mid.Inner"))
        assertEquals("demo.data.Other", name("Other"))
        assertEquals("demo.ui.Plain", name("Plain"))
        assertEquals("demo.ui.lower", name("lower"))
        assertEquals("demo.data.Other", name("Other"))
        fun at(pkg: String, p: String, imp: Map<String, String> = emptyMap()) =
            PreviewLocator.methodParams("@PreviewParameter($p::class) x: X", imp, pkg).single()["provider"]
        assertEquals("com.Foo.ui.Plain", at("com.Foo.ui", "Plain"))
        assertEquals("Plain\$Inner", at("", "Plain.Inner"))
        assertEquals("demo.Fruits", at("demo.ui", "fruits", mapOf("fruits" to "demo.Fruits")))
    }

    private fun namesOf(source: String): List<String?> {
        val file = File(workDir.value, "nested/Nested.kt").apply { parentFile.mkdirs(); writeText(source.trimIndent()) }
        return PreviewLocator.fromFile(file, MultiPreview(classPath)).map { it.params["name"] }
    }

    @Test fun `L 로 끝나는 멀티프리뷰 이름은 직접 사용과 재귀 확장에서 보존한다`() {
        val expected = listOf(mapOf("name" to "small phone", "widthDp" to "320"), mapOf("name" to "large phone", "widthDp" to "412"))
        for (annotation in listOf("PhonesL", "WrappedPhones")) {
            val file = File(workDir.value, "$annotation.kt").apply {
                writeText("package prevue.fixture.preview\n@$annotation\nfun A() {}")
            }
            assertEquals(expected, PreviewLocator.fromFile(file, MultiPreview(classPath)).map { it.params }, annotation)
        }
    }

    @Test fun `클래스 안에 선언한 멀티프리뷰를 푼다 — 같은 패키지 · 바깥 임포트 · 안쪽 임포트 · 별칭 · 완전한 이름`() {
        val phones = listOf("small phone", "large phone")
        assertEquals(phones, namesOf("package prevue.fixture.preview\n@Outer.Phones\nfun A() {}"))
        assertEquals(phones, namesOf("package demo.ui\nimport prevue.fixture.preview.Outer\n@Outer.Phones\nfun A() {}"))
        assertEquals(phones, namesOf("package demo.ui\nimport prevue.fixture.preview.Outer.Phones\n@Phones\nfun A() {}"))
        assertEquals(phones, namesOf("package demo.ui\nimport prevue.fixture.preview.Outer.Phones as Ph\n@Ph\nfun A() {}"))
        assertEquals(phones, namesOf("package demo.ui\n@prevue.fixture.preview.Outer.Phones\nfun A() {}"))
    }

    @Test fun `별표 임포트의 최상위와 중첩 멀티프리뷰를 푼다`() {
        val phones = listOf("small phone", "large phone")
        assertEquals(phones, namesOf("package demo.ui\nimport prevue.fixture.preview.*\n@PhonesL\nfun A() {}"))
        assertEquals(phones, namesOf("package demo.ui\nimport prevue.fixture.preview.Caps.*\nimport prevue.fixture.preview.*\n@Outer.Phones\nfun A() {}"))
        assertEquals(listOf("wide"), namesOf("package demo.ui\nimport prevue.fixture.preview.Caps.*\n@Wide\nfun A() {}"))
    }

    @Test fun `별표 임포트가 있어도 명시 임포트와 같은 패키지의 이름을 먼저 푼다`() {
        assertEquals(listOf("Tall"), namesOf("package demo.ui\nimport prevue.fixture.preview.Caps.*\nimport prevue.fixture.preview.Tall as Wide\n@Wide\nfun A() {}"))
        assertEquals(listOf("wide"), namesOf("package prevue.fixture.preview.Caps\nimport prevue.fixture.preview.*\n@Wide\nfun A() {}"))
    }

    @Test fun `대문자 세그먼트가 있는 패키지의 최상위 멀티프리뷰는 중첩으로 읽지 않는다`() {
        assertEquals(listOf("wide"), namesOf("package demo.ui\nimport prevue.fixture.preview.Caps.Wide\n@Wide\nfun A() {}"))
        assertEquals(listOf("wide"), namesOf("package demo.ui\n@prevue.fixture.preview.Caps.Wide\nfun A() {}"))
        assertEquals(listOf("wide"), namesOf("package prevue.fixture.preview.Caps\n@Wide\nfun A() {}"))
    }

    @Test fun `이름이 점으로 시작하는 골뱅이 글자는 어노테이션으로 읽지 않고 지나간다`() {
        assertEquals(listOf("Tall"), namesOf("package prevue.fixture.preview\n// mail@.example\n@Tall\nfun A() {}"))
    }

    @Test fun `파일 이름이 파사드가 되고 패키지가 없으면 앞에 붙이지 않는다`() {
        val dir = Files.createTempDirectory("prevue-src").toFile()
        val file = File(dir, "screens.kt").apply { writeText("@Preview\nfun A() {}\n") }
        try {
            assertEquals(listOf("ScreensKt.A"), PreviewLocator.fromFile(file).map { it.fqn })
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test fun `최상위 쉼표만 자른다 — 괄호 · 대괄호 · 제네릭 · 문자열 · 화살표`() {
        assertEquals(
            listOf("a: () -> Unit", "b: Map<String, Int>", "c: String = \"x, \\\"y\"", "d: List<(Int, Int) -> Unit>", "e = f(1, [2, 3])"),
            PreviewLocator.splitTopLevel("a: () -> Unit, b: Map<String, Int>, c: String = \"x, \\\"y\", d: List<(Int, Int) -> Unit>, e = f(1, [2, 3]) , "),
        )
        assertEquals(listOf(">x", "a > b", "y"), PreviewLocator.splitTopLevel(">x, a > b, y"))
        assertEquals(listOf("m: Map<() -> Unit, Int>", "n"), PreviewLocator.splitTopLevel("m: Map<() -> Unit, Int>, n"))
    }

    @Test fun `이름 인자는 a = b 뿐이다 — 같지 않음 · 같음 비교는 위치 인자다`() {
        assertEquals(mapOf("name" to "x != y"), PreviewLocator.parseArgsRaw("x != y"))
        assertEquals(mapOf("name" to "x == y"), PreviewLocator.parseArgsRaw("x == y"))
        assertEquals(mapOf("name" to "P::class", "limit" to "3"), PreviewLocator.parseArgsRaw("P::class, limit = 3"))
        assertEquals(
            mapOf("name" to "n", "fontScale" to "1.5", "backgroundColor" to "4294967295", "widthDp" to "1000"),
            PreviewLocator.parseArgs("\"n\", fontScale = 1.5f, backgroundColor = 0xFFFF_FFFF, widthDp = 1_000, device = Devices.PIXEL_4"),
        )
    }

    @Test fun `소스 대비책은 코틀린 or 와 FQN 으로 쓴 Configuration 상수를 푼다`() {
        assertEquals(
            mapOf("uiMode" to "33"),
            PreviewLocator.parseArgs("uiMode = android.content.res.Configuration.UI_MODE_NIGHT_YES or Configuration.UI_MODE_TYPE_NORMAL"),
        )
        assertEquals(mapOf("uiMode" to "33"), PreviewLocator.parseArgs("uiMode = UI_MODE_NIGHT_YES | UI_MODE_TYPE_NORMAL"))
    }
}
