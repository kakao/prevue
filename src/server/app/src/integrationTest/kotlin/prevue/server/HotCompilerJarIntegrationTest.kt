package prevue.server

import java.io.ByteArrayOutputStream
import java.io.File
import prevue.server.fake.observedSource
import java.nio.file.Files
import java.util.jar.JarEntry
import java.util.jar.JarOutputStream
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.condition.EnabledIf
import prevue.common.PrevueDispatchers
import prevue.server.fake.LaneSpy
import prevue.server.fake.realDispatchers
import prevue.outbound.compile.HotCompiler
import prevue.outbound.dump.ClasspathSpec
import prevue.json.Json

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@EnabledIf("prevue.server.HotCompilerJarIntegrationTest#available")
class HotCompilerJarIntegrationTest {
    private val out = Files.createTempDirectory("prevue-jar").toFile()
    private val lib = File(out, "lib.jar")
    private val libOverlay = File(out, "liboverlay")
    private val use = File(out, "src/com/example/pearl/keepalive/Use.kt")
    private lateinit var home: ClasspathSpec
    private lateinit var compiler: HotCompiler
    private lateinit var libCompiler: HotCompiler
    private lateinit var pearl: ClasspathSpec

    @BeforeAll fun up() {
        pearl = PearlFixture.warmup().first
        @Suppress("UNCHECKED_CAST")
        val m = Json.parse(pearl.file.readText()) as Map<String, Any?>
        val compile = (m["compileClassPath"] as List<*>).map { it.toString() } + lib.path
        home = ClasspathSpec.load(File(out, "spec.json").apply { writeText(Json.str(m + ("compileClassPath" to compile))) })
        compiler = PearlFixture.hotCompiler(home, File(out, "overlay"))
        libCompiler = PearlFixture.hotCompiler(pearl, libOverlay)
    }

    @Test fun `밖의 빌드가 같은 jar를 같은 크기 · mtime으로 다시 써도 새 시그니처로 컴파일한다`() = runBlocking {
        assertEquals("true", System.getProperty("kotlin.environment.keepalive"), "브리지가 환경 유지를 켜지 않았다")
        writeLib("fun greet(n: Int): Int = n")
        val stamp = lib.lastModified()
        val inode = Files.getAttribute(lib.toPath(), "unix:ino")
        val first = compileUse("fun useApi(): Int = lib.Api.greet(1)")
        assertTrue(first.ok, first.messages)

        writeLib("fun greet(s: String): String = s")
        lib.setLastModified(stamp)
        assertEquals(listOf(LIB_SIZE.toLong(), stamp, inode), listOf(lib.length(), lib.lastModified(), Files.getAttribute(lib.toPath(), "unix:ino")))
        val second = compileUse("fun useApi(): String = lib.Api.greet(\"x\")")
        assertTrue(second.ok, second.messages)
    }

    @Test fun `컴파일러 상태는 io 의 한 줄 뷰에서만 만진다`() = runBlocking {
        val io = LaneSpy(realDispatchers.io)
        val default = LaneSpy(realDispatchers.default)
        val lane = PearlFixture.hotCompiler(pearl, File(out, "lane"), PrevueDispatchers(io, default))
        try {
            val src = File(out, "lanesrc/com/example/pearl/lane/Lane.kt").apply { parentFile.mkdirs(); writeText("package com.example.pearl.lane\n\nobject Lane { fun one(): Int = 1 }\n") }
            val r = lane.compile(pearl.project, listOf(src))
            assertTrue(r.ok, r.messages)
            assertTrue(lane.hasClass(pearl.project, "com.example.pearl.lane.Lane"), "컴파일한 클래스가 오버레이에 없다")
            lane.builtAt(pearl.project)
        } finally { lane.close() }
        assertEquals(listOf(1 to "prevue-compiler"), io.lanes())
        assertTrue(io.view("prevue-compiler").dispatched >= 3, "컴파일 · 클래스 확인 · 표지가 청한 뷰에서 돌지 않았다")
        assertEquals(emptyList<LaneSpy.View>(), default.views)
        assertEquals(0 to 0, io.dispatched to default.dispatched, "뷰를 거치지 않고 디스패처에 바로 올렸다")
    }

    @Test fun `다시 띄운 컴파일러는 앞 회차의 오버레이를 이어 쓰고 컴파일한 뒤 바뀐 소스가 있으면 버린다`() = runBlocking {
        val overlay = File(out, "kept")
        val src = File(PearlFixture.dir, "feature/pearl/src/main/kotlin/com/example/pearl/feature/pearl/BlankStub.kt").canonicalFile
        val stub = "com.example.pearl.feature.pearl.BlankStubKt"
        val stamp = src.lastModified()
        PearlFixture.hotCompiler(pearl, overlay).use { first -> assertTrue(first.compile(pearl.project, listOf(src)).ok) }

        PearlFixture.hotCompiler(pearl, overlay).use { again ->
            assertEquals(true, again.matchesSource(src.observedSource().id))
            assertTrue(again.inOverlay(stub), "이어 쓴 클래스가 렌더 오버레이에 없다")
        }
        val original = src.readBytes()
        try {
            src.setLastModified(stamp + 2_000)
            PearlFixture.hotCompiler(pearl, overlay).use { touched ->
                assertEquals(true, touched.matchesSource(src.observedSource().id))
                assertTrue(touched.inOverlay(stub))
            }
            src.appendText("\n")
            src.setLastModified(stamp)
            PearlFixture.hotCompiler(pearl, overlay).use { changed ->
                assertEquals(null, changed.matchesSource(src.observedSource().id))
                assertFalse(changed.inOverlay(stub), "컴파일한 뒤 바뀐 소스의 옛 클래스가 남았다")
            }
        } finally { src.writeBytes(original); src.setLastModified(stamp) }
    }

    @Test fun `이어 쓴 뒤 앞 서버가 더한 멤버를 지우는 저장은 가림을 보고 한 번 더 컴파일한다`() = runBlocking {
        val overlay = File(out, "keptmembers")
        val src = File(PearlFixture.dir, "feature/pearl/src/main/kotlin/com/example/pearl/feature/pearl/BlankStub.kt").canonicalFile
        val original = src.readText()
        val stamp = src.lastModified()
        try {
            src.writeText(original + "\nfun keptExtra(n: Int): Int = n\n")
            PearlFixture.hotCompiler(pearl, overlay).use { first -> assertTrue(first.compile(pearl.project, listOf(src)).ok) }
            PearlFixture.hotCompiler(pearl, overlay).use { again ->
                assertTrue(again.inOverlay("com.example.pearl.feature.pearl.BlankStubKt"))
                src.writeText(original)
                assertTrue(again.compile(pearl.project, listOf(src)).ok)
                assertEquals(1, again.recompiled, "이어 쓴 클래스에만 있던 멤버를 보지 못했다")
            }
        } finally {
            src.writeText(original)
            src.setLastModified(stamp)
        }
    }

    private suspend fun compileUse(body: String) = compiler.compile(home.project,
        listOf(use.apply { parentFile.mkdirs(); writeText("package com.example.pearl.keepalive\n\n$body\n") }))

    private suspend fun writeLib(member: String) {
        File("$libOverlay.modules").deleteRecursively()
        val src = File(out, "libsrc/lib/Api.kt").apply { parentFile.mkdirs(); writeText("package lib\n\nobject Api {\n    $member\n}\n") }
        val r = libCompiler.compile(home.project, listOf(src))
        check(r.ok) { r.messages }
        val classes = File("$libOverlay.modules").listFiles()!!.single { it.isDirectory }
        val entries = File(classes, "lib").walkTopDown().filter { it.isFile }.map { it.relativeTo(classes).invariantSeparatorsPath to it.readBytes() }.toList()
        lib.outputStream().use { it.write(paddedJar(entries)) }
    }

    private fun paddedJar(entries: List<Pair<String, ByteArray>>): ByteArray {
        fun build(pad: Int) = ByteArrayOutputStream().also { b ->
            JarOutputStream(b).use { jar ->
                (entries + ("pad.bin" to ByteArray(pad))).forEach { (name, data) ->
                    jar.putNextEntry(JarEntry(name).apply {
                        method = ZipEntry.STORED
                        size = data.size.toLong(); compressedSize = data.size.toLong()
                        crc = CRC32().apply { update(data) }.value
                    })
                    jar.write(data)
                    jar.closeEntry()
                }
            }
        }.toByteArray()
        val bare = build(0).size
        check(bare <= LIB_SIZE) { "lib.jar가 ${bare}바이트라 $LIB_SIZE 에 못 맞춘다" }
        return build(LIB_SIZE - bare)
    }

    @AfterAll fun down() {
        runCatching { compiler.close() }; runCatching { libCompiler.close() }
        out.deleteRecursively()
    }

    companion object {
        private const val LIB_SIZE = 16_384
        @JvmStatic fun available(): Boolean = PearlFixture.available()
    }
}
