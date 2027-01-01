package prevue.application.service

import prevue.application.service.HotReload.Companion.reloadAnswer
import prevue.domain.model.BuildOutput
import prevue.server.fake.observedSource
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.server.fake.Fixture
import prevue.server.fake.awaitBoardFilled
import prevue.domain.model.BuildChange
import prevue.domain.model.CompileResult
import prevue.domain.model.LiteralSite
import prevue.domain.model.LiteralTable
import prevue.domain.model.SourceChange
import prevue.domain.model.ReloadResult
import prevue.domain.model.WaitResult
import prevue.server.fake.TestGraph

class LiteralPatchesTest {
    private val fx = Fixture()
    private val owner = "demo.LiveLiterals\$CardsKt"
    private val key = "Int\$arg-0\$call-pad\$fun-Card0"

    @AfterEach fun tearDown() = fx.close()

    private fun source(pad: Int, tail: String = "") =
        "package demo\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun Card0() { pad($pad) }\n@Preview\nfun Card1() {}\n$tail"

    private fun table(file: File, text: String = file.readText()): LiteralTable? {
        val match = Regex("pad\\((\\d+)\\)").find(text) ?: return null
        return LiteralTable(file.absolutePath, "demo.LiveLiterals\$${file.nameWithoutExtension}Kt",
            listOf(LiteralSite(key, match.groups[1]!!.range.first, "Int", true, match.groupValues[1].toInt())))
    }

    private fun opened(): TestGraph {
        fx.file.writeText(source(16))
        fx.compiler.literals = ::table
        return fx.graph().also { runBlocking { it.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }; it.workspace.awaitBoardFilled() }
    }

    private fun TestGraph.write(text: String, file: File = fx.file) { file.writeText(text); file.setLastModified(file.lastModified() + 1_000) }
    private fun TestGraph.watch(vararg files: File = arrayOf(fx.file)): ReloadResult = runBlocking {
        hotReload.applySave(files.map(File::getPath), "watch", SourceChange(files.map(File::observedSource), files.maxOf { it.lastModified() }, System.currentTimeMillis(), System.nanoTime()))
    }
    private fun TestGraph.waited(): WaitResult = runBlocking { renderWait.awaitRender(listOf(fx.file.path), timeoutMs = 5_000) }

    @Test fun `같은 내용의 감시 저장은 컴파일도 렌더도 하지 않는다`() {
        val uc = opened()
        uc.write(source(16)); assertTrue(uc.watch().reloadAnswer().ok)
        assertEquals(1, fx.compiler.compiled.size)
        uc.workspace.awaitBoardFilled()
        val gen = uc.workspace.now.board!!.gen
        fx.renderer.shown.clear()

        uc.write(source(16))
        assertEquals(ReloadResult.Unchanged(listOf(fx.file.path)), uc.watch())
        assertEquals(1, fx.compiler.compiled.size)
        assertEquals(emptyList<Any>(), fx.renderer.shown.toList())
        assertEquals(gen, uc.workspace.now.board!!.gen)
        assertTrue(RenderWait.Assessment(uc.waited()).ok)
    }

    @Test fun `리터럴만 바꾼 감시 저장은 컴파일 없이 값을 넣고 세대를 올린다`() {
        val uc = opened()
        uc.write(source(16)); uc.watch()
        uc.workspace.awaitBoardFilled()
        val gen = uc.workspace.now.board!!.gen

        uc.write(source(24))
        val rendered = uc.watch() as ReloadResult.Rendered
        assertEquals(CompileResult.LITERALS, rendered.result.shot.compile?.exitCode)
        assertEquals(1, fx.compiler.compiled.size)
        assertEquals(listOf(owner to mapOf<String, Any>(key to 24)), fx.renderer.patched.toList())
        val waited = uc.waited() as WaitResult.BoardDone
        assertTrue(RenderWait.Assessment(waited).ok)
        assertEquals(gen + 1, waited.gen)

        uc.write(source(16))
        uc.watch()
        assertEquals(mapOf<String, Any>(key to 16), fx.renderer.patched.last().second)
        assertEquals(1, fx.compiler.compiled.size)
    }

    @Test fun `인터랙티브 중 같은 내용의 저장은 상태를 지우지 않는다`() {
        val uc = opened()
        uc.write(source(16)); uc.watch()
        runBlocking { uc.boards.focus(0, by = "test") }
        fx.renderer.shown.clear()
        uc.write(source(16))
        assertEquals(ReloadResult.Unchanged(listOf(fx.file.path)), uc.watch())
        assertEquals(emptyList<Any>(), fx.renderer.shown.toList())
    }

    @Test fun `그 뒤 다른 파일을 컴파일했으면 같은 내용도 리터럴도 컴파일한다`() {
        val uc = opened()
        uc.write(source(16)); uc.watch()
        uc.write("package lib\nconst val accent = 2\n", fx.libFile); uc.watch(fx.libFile)
        val before = fx.compiler.compiled.size
        uc.write(source(16))
        assertEquals("OK", (uc.watch() as ReloadResult.Rendered).result.shot.compile?.exitCode)
        uc.write(source(24))
        assertEquals(CompileResult.LITERALS, (uc.watch() as ReloadResult.Rendered).result.shot.compile?.exitCode)
        assertEquals(before + 1, fx.compiler.compiled.size)
    }

    @Test fun `지금 그림에 실패가 있으면 같은 내용의 저장은 다시 시도다`() {
        val uc = opened()
        uc.write(source(16)); uc.watch()
        uc.workspace.awaitBoardFilled()
        fx.renderer.exceptions.add("흔들리는 렌더")
        uc.write(source(16, "// 코드가 바뀌었다\n")); assertFalse(uc.watch().reloadAnswer().ok)
        uc.write(source(16, "// 코드가 바뀌었다\n"))
        assertTrue(uc.watch() is ReloadResult.Rendered)
        assertEquals(3, fx.compiler.compiled.size)
    }

    @Test fun `실패한 컴파일 뒤 남은 장부의 키와 겹치면 컴파일한다`() {
        val uc = opened()
        val other = fx.previewFile("Other", 1).apply { writeText(source(16).replace("Card1", "Other1")) }
        uc.write(source(16)); uc.write(other.readText(), other); uc.watch(fx.file, other)
        uc.write(source(24)); assertEquals(CompileResult.LITERALS, (uc.watch() as ReloadResult.Rendered).result.shot.compile?.exitCode)
        fx.compiler.broken = setOf(fx.file)
        uc.write(source(24, "fun broken( {\n")); assertTrue(uc.watch() is ReloadResult.CompileFailed)
        uc.write(other.readText() + "// 코드가 바뀌었다\n", other); uc.watch(other)
        uc.write(other.readText().replace("pad(16)", "pad(40)"), other)
        assertEquals("OK", (uc.watch(other) as ReloadResult.Rendered).result.shot.compile?.exitCode)
    }

    @Test fun `reload와 인터랙티브는 리터럴만 바꿔도 컴파일한다`() {
        val uc = opened()
        uc.write(source(16)); uc.watch()
        uc.write(source(24))
        runBlocking { uc.hotReload.applySave(listOf(fx.file.path), "agent") }
        assertEquals(2, fx.compiler.compiled.size)

        runBlocking { uc.boards.focus(0, by = "test") }
        uc.write(source(32)); uc.watch()
        assertEquals(3, fx.compiler.compiled.size)
        assertEquals(emptyList<Any>(), fx.renderer.patched.toList())
    }

    @Test fun `컴파일이 실패하면 다음 리터럴 저장도 컴파일한다`() {
        val uc = opened()
        uc.write(source(16)); uc.watch()
        fx.compiler.ok = false
        uc.write(source(16, "fun broken( {\n")); assertTrue(uc.watch() is ReloadResult.CompileFailed)
        fx.compiler.ok = true
        uc.write(source(24))
        assertEquals("OK", (uc.watch() as ReloadResult.Rendered).result.shot.compile?.exitCode)
        assertEquals(3, fx.compiler.compiled.size)
    }

    @Test fun `다시 컴파일한 파일과 밖의 빌드가 지운 모듈은 넣어 둔 값을 뺀다`() {
        val uc = opened()
        uc.write(source(16)); uc.watch()
        uc.write(source(24)); uc.watch()
        fx.renderer.dropped.clear()
        uc.write(source(24, "// 코드가 바뀌었다\n")); uc.watch()
        assertEquals(listOf(owner), fx.renderer.dropped.distinct())

        uc.write(source(40, "// 코드가 바뀌었다\n")); uc.watch()
        fx.renderer.dropped.clear()
        runBlocking { uc.externalBuilds.applyBuild(BuildChange(own = listOf(BuildOutput(File(fx.root, "app/build/classes").absolutePath)), outputsExist = true), done = true) }
        assertEquals(listOf(owner), fx.renderer.dropped.distinct())
        uc.write(source(48, "// 코드가 바뀌었다\n"))
        assertEquals("OK", (uc.watch() as ReloadResult.Rendered).result.shot.compile?.exitCode)
    }

    @Test fun `CR 이나 BOM 이 든 파일은 리터럴만 바꿔도 컴파일한다`() {
        val uc = opened()
        uc.write(source(16).replace("\n", "\r\n")); uc.watch()
        uc.write(source(24).replace("\n", "\r\n"))
        assertEquals("OK", (uc.watch() as ReloadResult.Rendered).result.shot.compile?.exitCode)
        uc.write("\uFEFF" + source(16)); uc.watch()
        uc.write("\uFEFF" + source(24))
        assertEquals("OK", (uc.watch() as ReloadResult.Rendered).result.shot.compile?.exitCode)
        assertEquals(emptyList<Any>(), fx.renderer.patched.toList())
    }

    @Test fun `한 묶음의 두 파일이 키가 겹치면 리터럴만 바꿔도 컴파일한다`() {
        val uc = opened()
        val other = fx.previewFile("Other", 1).apply { writeText(source(16).replace("Card1", "Other1")) }
        uc.write(source(16)); uc.write(other.readText(), other); uc.watch(fx.file, other)
        uc.write(source(24)); uc.write(other.readText().replace("pad(16)", "pad(40)"), other)
        assertEquals("OK", (uc.watch(fx.file, other) as ReloadResult.Rendered).result.shot.compile?.exitCode)
        assertEquals(emptyList<Any>(), fx.renderer.patched.toList())
    }

    @Test fun `컴파일하는 사이 또 저장된 파일은 다음 리터럴 저장도 컴파일한다`() {
        val uc = opened()
        uc.write(source(16))
        fx.compiler.literals = { file -> table(file, source(16)) }
        fx.compiler.fails = { _, _ -> uc.write(source(20)); false }
        uc.watch()
        fx.compiler.fails = { _, _ -> false }
        fx.compiler.literals = ::table
        uc.write(source(24))
        assertEquals("OK", (uc.watch() as ReloadResult.Rendered).result.shot.compile?.exitCode)
    }

    @Test fun `넣어 둔 값은 리터럴 저장과 실패한 컴파일로는 빼지 않는다`() {
        val uc = opened()
        uc.write(source(16)); uc.watch()
        uc.write(source(24)); uc.watch()
        fx.renderer.dropped.clear()
        uc.write(source(32)); assertEquals(CompileResult.LITERALS, (uc.watch() as ReloadResult.Rendered).result.shot.compile?.exitCode)
        fx.compiler.ok = false
        uc.write(source(32, "fun broken( {\n")); assertTrue(uc.watch() is ReloadResult.CompileFailed)
        assertEquals(emptyList<String>(), fx.renderer.dropped.toList())
    }

    @Test fun `다른 파일의 컴파일이 실패한 뒤에는 리터럴만 바꿔도 컴파일한다`() {
        val uc = opened()
        uc.write(source(16)); uc.watch()
        fx.compiler.ok = false
        uc.write("package lib\nfun broken( {\n", fx.libFile); assertTrue(uc.watch(fx.libFile) is ReloadResult.CompileFailed)
        fx.compiler.ok = true
        uc.write(source(24))
        assertEquals("OK", (uc.watch() as ReloadResult.Rendered).result.shot.compile?.exitCode)
    }

    @Test fun `실패한 묶음에서 성공한 모듈의 값만 뺀다`() {
        val uc = opened()
        val lib = "package lib\nfun libCard() { pad(16) }\n"
        fx.compiler.literals = { file -> table(file)?.let { table -> if (file == fx.libFile) table.copy(sites = table.sites.map { it.copy(key = "lib") }) else table } }
        uc.write(source(16)); uc.write(lib, fx.libFile); uc.watch(fx.file, fx.libFile)
        uc.write(source(24)); uc.write(lib.replace("16", "24"), fx.libFile)
        assertEquals(CompileResult.LITERALS, (uc.watch(fx.file, fx.libFile) as ReloadResult.Rendered).result.shot.compile?.exitCode)
        fx.renderer.dropped.clear()
        fx.compiler.fails = { module, _ -> module == ":app" }
        uc.write(source(24, "// 코드가 바뀌었다\n")); uc.write(lib + "// 코드가 바뀌었다\n", fx.libFile)
        assertTrue(uc.watch(fx.file, fx.libFile) is ReloadResult.CompileFailed)
        assertEquals(listOf("demo.LiveLiterals\$ThemeKt"), fx.renderer.dropped.distinct())
    }

    @Test fun `한 묶음에서 하나라도 못 넣으면 컴파일하고 앞서 넣은 값을 뺀다`() {
        val uc = opened()
        val lib = "package lib\nfun libCard() { pad(16) }\n"
        fx.compiler.literals = { file -> table(file)?.let { table -> if (file == fx.libFile) table.copy(sites = table.sites.map { it.copy(key = "lib") }) else table } }
        uc.write(source(16)); uc.write(lib, fx.libFile); uc.watch(fx.file, fx.libFile)
        fx.renderer.refuses = setOf("demo.LiveLiterals\$ThemeKt")
        fx.renderer.dropped.clear()
        uc.write(source(24)); uc.write(lib.replace("16", "24"), fx.libFile)
        assertEquals("OK", (uc.watch(fx.file, fx.libFile) as ReloadResult.Rendered).result.shot.compile?.exitCode)
        assertEquals(listOf(owner to mapOf<String, Any>(key to 24)), fx.renderer.patched.toList())
        assertTrue(owner in fx.renderer.dropped)
    }
}
