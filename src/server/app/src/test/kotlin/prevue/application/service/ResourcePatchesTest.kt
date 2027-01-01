package prevue.application.service

import prevue.server.fake.observedSource
import prevue.outbound.bindings.SystemClocks
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.server.fake.FakeResourceValues
import prevue.server.fake.Fixture
import prevue.server.fake.awaitBoardFilled
import prevue.domain.model.CompileResult
import prevue.common.MonotonicClock
import prevue.domain.model.ResourceFile
import prevue.domain.model.ResourceKey
import prevue.domain.model.SourceChange
import prevue.application.port.SourceFileRepository
import prevue.application.service.HotReload.Companion.reloadAnswer
import prevue.domain.model.ReloadResult
import prevue.domain.model.RenderFact.NO
import prevue.domain.model.RenderFact.UNKNOWN
import prevue.domain.model.RenderFact.YES
import prevue.domain.model.RenderState
import prevue.domain.model.WaitResult
import prevue.domain.policy.StaleReasons
import prevue.server.fake.TestGraph

class ResourcePatchesTest {
    private val fx = Fixture(extraResources = listOf("app/src/debug/res"))
    private val title = ResourceKey("string", "title", "")
    private val values = FakeResourceValues(hashMapOf(title to "A", ResourceKey("string", "done", "") to "Done"))

    @AfterEach fun tearDown() = fx.close()

    private fun xml(vararg items: Pair<String, String>) = "<resources>\n" + items.joinToString("") { (name, text) -> "    <string name=\"$name\">$text</string>\n" } + "</resources>\n"

    private fun opened(file: File = fx.valuesFile(xml("title" to "A", "done" to "Done"))): Pair<TestGraph, File> {
        val uc = fx.graph(resources = values)
        uc.resourcePatches.rememberValues()
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        uc.workspace.awaitBoardFilled()
        return uc to file
    }

    private fun write(valuesFile: File, text: String) { valuesFile.writeText(text); valuesFile.setLastModified(valuesFile.lastModified() + 1_000) }
    private fun TestGraph.watch(vararg files: File): ReloadResult = runBlocking {
        hotReload.applySave(files.map(File::getPath), "watch", SourceChange(files.map(File::observedSource), files.maxOf { it.lastModified() }, System.currentTimeMillis(), System.nanoTime()))
    }

    @Test fun `커스텀 폴더의 첫 저장과 다음 저장을 컴파일 없이 적용한다`() {
        Fixture(resourceDir = "res-common").use { project ->
            val file = project.valuesFile(xml("title" to "A"))
            val outside = File(project.root, "unused/res/values/strings.xml").apply { parentFile.mkdirs(); writeText(file.readText()) }
            val other = project.valuesFile("plain text", name = "notes.txt")
            val uc = project.graph(resources = values)
            assertTrue(uc.sourceFiles.resources(outside.path).isEmpty())
            assertTrue(uc.sourceFiles.resources(other.path).isEmpty())
            assertEquals(1, uc.resourcePatches.rememberValues())
            for (text in listOf("B", "C")) {
                write(file, xml("title" to text))
                runBlocking { uc.watchers.applyResources(SourceChange(listOf(file.observedSource()), file.lastModified(), 0, 0)) }
                assertEquals(text, values.over[title])
                assertTrue(uc.workspace.now.stale.isEmpty())
            }
            assertTrue(project.compiler.compiled.isEmpty())
        }
    }

    @Test fun `실제 폴더의 감시 이벤트 하나로 링크된 기본과 야간 구성을 모두 갱신하고 기다린다`() {
        val shared = File(fx.root, "shared/colors").apply { mkdirs() }
        val file = File(shared, "labels.xml").apply { writeText(xml("title" to "A")) }
        fx.resRoot.mkdirs()
        val links = listOf("values", "values-night").map {
            Files.createSymbolicLink(File(fx.resRoot, it).toPath(), shared.toPath()).toFile()
        }
        val night = title.copy(qualifiers = "night")
        values.apk[night] = "A"
        val (uc, _) = opened(file)
        write(file, xml("title" to "B"))
        val result = runBlocking { uc.watchers.applyResources(SourceChange(listOf(file.observedSource()), file.lastModified(), 0, 0)) }
        assertTrue(result is ReloadResult.Rendered, "$result")
        assertEquals(mapOf(title to "B", night to "B"), values.over)
        assertTrue(fx.compiler.compiled.isEmpty())
        val waited = runBlocking { uc.renderWait.awaitRender(links.map { File(it, file.name).path }, 5_000) }
        assertTrue(waited is WaitResult.BoardDone && waited.complete, "$waited")
    }

    @Test fun `야간 링크를 옮긴 뒤 기존 원본의 저장은 기본 구성에만 속한다`() {
        val file = fx.valuesFile(xml("title" to "A"))
        val night = File(fx.resRoot, "values-night").toPath()
        Files.createSymbolicLink(night, file.parentFile.toPath())
        val repo = fx.graph().sourceFiles
        assertEquals(2, repo.resources(file.path).size)
        val moved = File(fx.root, "shared/night").apply { mkdirs() }
        val other = File(moved, file.name).apply { writeText(xml("title" to "B")) }
        Files.delete(night)
        Files.createSymbolicLink(night, moved.toPath())
        val base = repo.resources(file.path, file.observedSource().id).single()
        val dark = repo.resources(other.path).single()
        assertEquals("values", base.id.folder)
        assertEquals("values-night", dark.id.folder)
        assertEquals(setOf(base, dark), repo.valueFiles().toSet())
    }

    @Test fun `폴더까지 사라진 파일의 삭제 이벤트는 감시 시작 시의 구성에 속한다`() {
        val file = fx.valuesFile(xml("title" to "A"))
        val repo = fx.graph().sourceFiles
        val before = repo.valueFiles()
        val observed = file.observedSource()
        assertTrue(file.delete())
        assertTrue(file.parentFile.delete())
        assertEquals(before, repo.resources(observed.path, observed.id))
    }

    @Test fun `시작할 때 읽지 못한 파일은 기억한 수에서 뺀다`() {
        fx.valuesFile(xml("title" to "A"))
        fx.valuesFile(xml("done" to "Done"), name = "lost.xml")
        val repo = fx.graph().sourceFiles
        val sources = object : SourceFileRepository by repo {
            override fun read(resource: ResourceFile) = if (resource.name == "lost.xml") null else repo.read(resource)
        }
        assertEquals(1, ResourcePatches(values, sources, SystemClocks.monotonic).rememberValues())
    }

    @Test fun `시작할 때 읽는 사이 끝난 저장의 내용과 시각을 보존한다`() = runTest {
        val file = fx.valuesFile(xml("title" to "A"))
        val repo = fx.graph().sourceFiles
        var duringRead: (() -> Unit)? = null
        val sources = object : SourceFileRepository by repo {
            override fun read(resource: ResourceFile) = repo.read(resource).also { duringRead?.invoke() }
        }
        val patches = ResourcePatches(values, sources, SystemClocks.monotonic)
        val files = sources.valueFiles()
        patches.rememberValues()
        duringRead = {
            duringRead = null
            write(file, xml("title" to "B"))
            runBlocking { patches.apply(files) }
        }
        patches.rememberValues()
        assertTrue(patches.behind().isEmpty())
        write(file, xml("title" to "C"))
        assertNull(patches.apply(files).stale)
        assertEquals("C", values.over[title])
    }

    @Test fun `한 XML을 공유하는 링크가 있어도 두 리소스 구성을 모두 갱신한다`() {
        val source = fx.valuesFile(xml("title" to "A", "done" to "Done"))
        val french = File(fx.resRoot, "values-fr/strings.xml").apply { parentFile.mkdirs() }
        Files.createSymbolicLink(french.toPath(), source.toPath())
        val localizedTitle = ResourceKey("string", "title", "fr")
        values.apk[localizedTitle] = "A"
        values.apk[ResourceKey("string", "done", "fr")] = "Done"
        val (uc, _) = opened(source)

        write(source, xml("title" to "B", "done" to "Done"))
        val result = uc.watch(source, french)

        assertTrue(result is ReloadResult.Rendered, "$result")
        assertEquals("B", values.over[title])
        assertEquals("B", values.over[localizedTitle])
    }

    @Test fun `한 묶음의 판정은 넣기 전의 값과 견준다 — 앞 파일에 넣은 값이 뒤 파일의 지금 값이 되지 않는다`() {
        val main = fx.valuesFile(xml("title" to "A"))
        val debug = File(fx.root, "app/src/debug/res/values/strings.xml").apply { parentFile.mkdirs(); writeText(xml("title" to "A")) }
        val repo = fx.graph().sourceFiles
        val patches = ResourcePatches(values, repo, SystemClocks.monotonic)
        assertEquals(2, patches.rememberValues())
        main.writeText(xml("title" to "B"))
        debug.writeText(xml("title" to "C"))
        val out = runBlocking { patches.apply(listOf(main, debug).flatMap { patches.resources(it.path) }) }
        assertNull(out.stale, "뒤 파일이 앞 파일에 넣은 값과 견줘 낡음이 됐다")
        assertEquals(2, values.puts.size)
    }

    @Test fun `기존 값을 고쳐 저장하면 컴파일 없이 그 값으로 보드를 다시 그린다`() {
        val (uc, valuesFile) = opened()
        val gen = uc.workspace.now.board!!.gen
        val codeChanges = fx.renderer.codeChanges
        fx.renderer.shown.clear()
        write(valuesFile, xml("title" to "B", "done" to "Done"))
        val reloaded = uc.watch(valuesFile) as ReloadResult.Rendered
        assertEquals(CompileResult.RESOURCES, reloaded.result.shot.compile?.exitCode)
        assertEquals(listOf(listOf(title)), values.puts.toList())
        assertEquals("B", values.over[title])
        assertTrue(fx.compiler.compiled.isEmpty(), "컴파일했다")
        assertEquals(codeChanges, fx.renderer.codeChanges, "로더를 버렸다 — 값만 바뀌면 같은 로더로 그린다")
        assertTrue(uc.workspace.now.stale.isEmpty(), "낡음이 섰다: ${uc.workspace.now.stale}")
        uc.workspace.awaitBoardFilled()
        assertTrue(uc.workspace.now.board!!.gen > gen, "보드 세대가 그대로다")
        assertEquals(3, fx.renderer.shown.size, "보드를 다 다시 그리지 않았다")
    }

    @Test fun `wait가 values 저장을 기다려 새 그림으로 답한다`() {
        val (uc, valuesFile) = opened()
        write(valuesFile, xml("title" to "B", "done" to "Done"))
        uc.watch(valuesFile)
        val waited = runBlocking { uc.renderWait.awaitRender(listOf(valuesFile.path), timeoutMs = 5_000) }
        assertTrue(waited is WaitResult.BoardDone && waited.complete, "$waited")
    }

    @Test fun `값 하나를 고친 저장은 그 항목만 렌더러에서 찾는다`() {
        val (uc, file) = opened()
        write(file, xml("title" to "B", "done" to "Done"))
        uc.watch(file)
        assertEquals(listOf(listOf(title)), values.lookups.toList())
    }

    @Test fun `새 항목은 R id를 받아 낡음 없이 넣는다`() {
        val (uc, file) = opened()
        write(file, xml("title" to "A", "done" to "Done", "fresh" to "New"))
        assertTrue(uc.watch(file) is ReloadResult.Rendered)
        val fresh = ResourceKey("string", "fresh", "")
        assertEquals(listOf(fresh), values.declared.toList())
        assertEquals("New", values.over[fresh])
        assertTrue(uc.workspace.now.stale.isEmpty(), "${uc.workspace.now.stale}")
    }

    @Test fun `새 항목보다 먼저 저장돼 실패한 코드를 항목이 들어온 저장에 다시 컴파일한다`() {
        val (uc, file) = opened()
        fx.compiler.broken = setOf(fx.file)
        runBlocking { uc.hotReload.applySave(listOf(fx.file.path), "watch") }
        fx.compiler.broken = emptySet()
        write(file, xml("title" to "A", "done" to "Done", "fresh" to "New"))
        assertTrue(uc.watch(file) is ReloadResult.Rendered)
        assertEquals(listOf(fx.file), fx.compiler.compiled.last())
        assertTrue(runBlocking { uc.renderWait.awaitRender(listOf(file.path, fx.file.path), timeoutMs = 2_000) } is WaitResult.BoardDone)
    }

    @Test fun `감시가 values 저장을 아직 알리지 않았어도 코드 저장이 먼저 읽는다`() {
        val (uc, file) = opened()
        write(file, xml("title" to "A", "done" to "Done", "fresh" to "New"))
        uc.watch(fx.file)
        assertEquals("New", values.over[ResourceKey("string", "fresh", "")])
        assertEquals(ReloadResult.Unchanged(listOf(file.path)), uc.watch(file))
    }

    @Test fun `코드 저장은 쓰는 도중인 values를 건드리지 않는다`() {
        val (uc, file) = opened()
        write(file, "<resources>\n    <string name=\"title\">B")
        uc.watch(fx.file)
        assertTrue(uc.workspace.now.stale.isEmpty(), "${uc.workspace.now.stale}")
        write(file, xml("title" to "B", "done" to "Done"))
        assertTrue(uc.watch(file) is ReloadResult.Rendered)
    }

    private fun caughtUp(vararg items: Pair<String, String>, others: () -> Unit = {}): TestGraph {
        fx.valuesFile(xml(*items)).setLastModified(5_000)
        others()
        values.preparedAtMs = 4_000
        val uc = fx.graph(resources = values)
        uc.resourcePatches.rememberValues()
        uc.hotReload.catchUpValuesIn(fx.scope)
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        return uc
    }

    @Test fun `서버가 꺼진 동안 바뀐 값과 새 항목을 첫 그림 전에 넣는다`() {
        val uc = caughtUp("title" to "B", "done" to "Done", "fresh" to "New")
        assertEquals(mapOf(title to "B", ResourceKey("string", "fresh", "") to "New"), values.over)
        assertTrue(uc.workspace.now.stale.isEmpty(), "${uc.workspace.now.stale}")
    }

    @Test fun `꺼진 동안 바뀐 값을 다른 소스 세트도 정의하면 넣지 않고 낡음이다`() {
        val debug = File(fx.resRoot.parentFile, "res/values/debug.xml")
        val uc = caughtUp("title" to "B", "done" to "Done", others = { debug.writeText(xml("title" to "A")); debug.setLastModified(1_000) })
        assertTrue(values.over.isEmpty(), "${values.over}")
        assertTrue("another definition" in uc.workspace.now.stale[StaleReasons.RESOURCES]?.message?.text.orEmpty())
    }

    @Test fun `준비한 뒤로 안 바뀐 values는 읽지 않는다`() {
        fx.valuesFile(xml("title" to "B")).setLastModified(3_000)
        values.preparedAtMs = 4_000
        val uc = fx.graph(resources = values)
        uc.resourcePatches.rememberValues()
        assertNull(uc.hotReload.catchUpValuesIn(fx.scope))
    }

    @Test fun `R id를 붙이지 못한 새 항목은 그리지 않고 낡음과 할 일을 세운다`() {
        val (uc, valuesFile) = opened()
        values.declareOk = false
        fx.renderer.shown.clear()
        write(valuesFile, xml("title" to "A", "done" to "Done", "fresh" to "New"))
        val reloaded = uc.watch(valuesFile)
        assertTrue(reloaded is ReloadResult.ResourcesStale, "$reloaded")
        val stale = uc.workspace.now.stale[StaleReasons.RESOURCES]!!
        assertTrue("Ask your agent to refresh the resources for ${uc.workspace.now.current!!.file!!.location}" in stale.remedy.text, stale.remedy.text)
        assertTrue("new entry" in stale.message?.text.orEmpty(), stale.message?.text)
        assertTrue(fx.renderer.shown.isEmpty(), "다시 그렸다")
        val waited = runBlocking { uc.renderWait.awaitRender(listOf(valuesFile.path), timeoutMs = 2_000) }
        assertTrue(waited is WaitResult.BoardDone && waited.stale.containsKey(StaleReasons.RESOURCES), "$waited")
    }

    @Test fun `낡음이 선 뒤에도 값만 바뀐 저장은 계속 넣는다`() {
        val (uc, valuesFile) = opened()
        values.declareOk = false
        write(valuesFile, xml("title" to "A", "done" to "Done", "fresh" to "New"))
        uc.watch(valuesFile)
        write(valuesFile, xml("title" to "C", "done" to "Done", "fresh" to "New"))
        val result = uc.watch(valuesFile)
        assertTrue(result is ReloadResult.Rendered)
        val answer = result.reloadAnswer()
        assertFalse(answer.ok)
        assertEquals(RenderState(YES, UNKNOWN), answer.assessment.overall)
        assertEquals(uc.workspace.now.stale, answer.assessment.stale)
        assertEquals("C", values.over[title])
        assertTrue(uc.workspace.now.stale.containsKey(StaleReasons.RESOURCES), "낡음은 사람이 Gradle로 닫는다 — 남아야 한다")
    }

    @Test fun `값이 그대로인 저장은 그리지 않는다`() {
        val (uc, valuesFile) = opened()
        fx.renderer.shown.clear()
        write(valuesFile, "<!-- 주석 -->\n" + xml("title" to "A", "done" to "Done"))
        val result = uc.watch(valuesFile)
        assertEquals(ReloadResult.Unchanged(listOf(valuesFile.path)), result)
        val answer = result.reloadAnswer()
        assertTrue(answer.ok)
        assertEquals(RenderState(UNKNOWN, UNKNOWN), answer.assessment.overall)
        assertTrue(fx.renderer.shown.isEmpty())
        assertTrue(uc.workspace.now.stale.isEmpty())
    }

    @Test fun `서버가 뜬 뒤 생긴 values 파일은 저장 전을 몰라 낡음이다`() {
        val (uc, _) = opened()
        val late = fx.valuesFile(xml("title" to "제목"), dir = "values-ko")
        assertTrue(uc.watch(late) is ReloadResult.ResourcesStale)
        assertTrue("before the save" in uc.workspace.now.stale[StaleReasons.RESOURCES]!!.message?.text.orEmpty())
    }

    @Test fun `렌더러에 넣지 못하면 낡음이다`() {
        val (uc, valuesFile) = opened()
        values.putOk = false
        write(valuesFile, xml("title" to "B", "done" to "Done"))
        assertTrue(uc.watch(valuesFile) is ReloadResult.ResourcesStale)
        assertTrue("Couldn't put" in uc.workspace.now.stale[StaleReasons.RESOURCES]!!.message?.text.orEmpty())
    }

    @Test fun `렌더러가 값을 얹을 수 없으면 지금처럼 낡음이다`() {
        val valuesFile = fx.valuesFile(xml("title" to "A"))
        val uc = fx.graph(resources = null).also { it.resourcePatches.rememberValues() }
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        write(valuesFile, xml("title" to "B"))
        assertTrue(uc.watch(valuesFile) is ReloadResult.ResourcesStale)
    }

    @Test fun `보여 주는 것이 없어도 값은 얹는다`() {
        val valuesFile = fx.valuesFile(xml("title" to "A", "done" to "Done"))
        val uc = fx.graph(resources = values).also { it.resourcePatches.rememberValues() }
        write(valuesFile, xml("title" to "B", "done" to "Done"))
        assertEquals(ReloadResult.NothingShown, uc.watch(valuesFile))
        assertEquals("B", values.over[title])
    }

    @Test fun `깨진 XML을 저장했다 고치면 다시 값만 넣는다`() {
        val (uc, valuesFile) = opened()
        write(valuesFile, "<resources>\n    <string name=\"title\">B</string>\n")
        assertTrue(uc.watch(valuesFile) is ReloadResult.ResourcesStale)
        write(valuesFile, xml("title" to "B", "done" to "Done"))
        assertTrue(uc.watch(valuesFile) is ReloadResult.Rendered)
        assertEquals("B", values.over[title])
    }

    @Test fun `넣지 못한 값은 다음 저장의 기준이 되지 않는다`() {
        val (uc, valuesFile) = opened()
        values.putOk = false
        write(valuesFile, xml("title" to "B", "done" to "Done"))
        uc.watch(valuesFile)
        values.putOk = true
        write(valuesFile, xml("title" to "C", "done" to "Done"))
        assertTrue(uc.watch(valuesFile) is ReloadResult.Rendered, "넣지 못한 B를 저장 전 값으로 삼았다")
        assertEquals("C", values.over[title])
    }

    @Test fun `낡음의 이유는 이번 저장의 것이다`() {
        val (uc, valuesFile) = opened()
        values.declareOk = false
        write(valuesFile, xml("title" to "A", "done" to "Done", "fresh" to "New"))
        uc.watch(valuesFile)
        write(valuesFile, xml("title" to "A", "fresh" to "New"))
        val reloaded = uc.watch(valuesFile) as ReloadResult.ResourcesStale
        assertTrue("was removed" in reloaded.why.text, reloaded.why.text)
        assertTrue("was removed" in uc.workspace.now.stale[StaleReasons.RESOURCES]!!.message?.text.orEmpty())
    }

    private class UnsettledReads(private val real: SourceFileRepository, private val file: File, private val unsettled: String?) : SourceFileRepository by real {
        var left = 0
        override fun read(resource: prevue.domain.model.ResourceFile): String? =
            if (resource.path == file.absolutePath && left-- > 0) unsettled else real.read(resource)
    }

    private fun unsettledPatches(valuesFile: File, unsettled: String?, reads: Int, clock: MonotonicClock): ResourcePatches {
        val sources = UnsettledReads(fx.graph().sourceFiles, valuesFile, unsettled)
        return ResourcePatches(values, sources, clock).also { it.rememberValues(); sources.left = reads }
    }

    @Test fun `삭제가 확정된 경로에 다시 만든 파일은 이전 값을 기준으로 덮어쓰지 않는다`() = runTest {
        val file = fx.valuesFile(xml("title" to "A"))
        val repo = fx.graph().sourceFiles
        val patches = ResourcePatches(values, repo) { testScheduler.currentTime * 1_000_000 }
        val files = repo.valueFiles()
        patches.rememberValues()
        assertTrue(file.delete())
        assertTrue(patches.apply(files).stale != null)
        write(file, xml("title" to "B"))
        val result = patches.apply(repo.valueFiles())
        assertTrue("appeared after" in result.stale?.text.orEmpty())
        assertTrue(values.over.isEmpty())
    }

    @Test fun `삭제와 쓰기 중인 파일이 함께 있어도 500ms만 기다리고 도중에 채워진 값을 반영한다`() = runTest {
        val gone = fx.valuesFile(xml("gone" to "A"), name = "a.xml")
        val other = fx.valuesFile(xml("other" to "A"), name = "b.xml")
        val file = fx.valuesFile(xml("title" to "A"), name = "c.xml")
        val repo = fx.graph().sourceFiles
        val files = repo.valueFiles()
        val reads = mutableListOf<Long>()
        val sources = object : SourceFileRepository by repo {
            override fun read(resource: ResourceFile): String? {
                if (resource.name == file.name && !gone.exists()) {
                    reads += testScheduler.currentTime
                    if (testScheduler.currentTime < 150) return ""
                }
                return repo.read(resource)
            }
        }
        val patches = ResourcePatches(values, sources) { testScheduler.currentTime * 1_000_000 }
        patches.rememberValues()
        gone.delete()
        other.delete()
        write(file, xml("title" to "B"))
        val result = patches.apply(files)
        assertTrue(result.stale != null)
        assertEquals("B", values.over[title])
        assertEquals(listOf(0L, 50L, 100L, 150L), reads)
        assertEquals(500L, testScheduler.currentTime)
    }

    @Test fun `지웠다 곧 다시 만든 values 파일은 저장으로 본다`() = runTest {
        val valuesFile = fx.valuesFile(xml("title" to "A", "done" to "Done"))
        val patches = unsettledPatches(valuesFile, unsettled = null, reads = 3, clock = { testScheduler.currentTime * 1_000_000 })
        valuesFile.writeText(xml("title" to "B", "done" to "Done"))
        val out = patches.apply(patches.resources(valuesFile.path))
        assertNull(out.stale, "${out.stale}")
        assertEquals("B", values.over[title])
        assertEquals(150, testScheduler.currentTime)
    }

    @Test fun `쓰는 도중이라 비어 있는 values 파일은 채워질 때까지 기다린다`() = runTest {
        val valuesFile = fx.valuesFile(xml("title" to "A", "done" to "Done"))
        val patches = unsettledPatches(valuesFile, unsettled = "", reads = 3, clock = { testScheduler.currentTime * 1_000_000 })
        valuesFile.writeText(xml("title" to "B", "done" to "Done"))
        val out = patches.apply(patches.resources(valuesFile.path))
        assertNull(out.stale, "${out.stale}")
        assertEquals("B", values.over[title])
        assertEquals(150, testScheduler.currentTime)
    }

    @Test fun `유예가 끝나도 비어 있는 values 파일은 읽지 못한 것으로 낡음이다`() = runTest {
        val valuesFile = fx.valuesFile(xml("title" to "A", "done" to "Done"))
        val patches = unsettledPatches(valuesFile, unsettled = "", reads = Int.MAX_VALUE, clock = { testScheduler.currentTime * 1_000_000 })
        val out = patches.apply(patches.resources(valuesFile.path))
        assertTrue("Couldn't read the XML" in out.stale?.text.orEmpty(), "${out.stale}")
        assertEquals(500, testScheduler.currentTime)
    }

    @Test fun `values reload가 낡음이면 다시 그리지 않고 낡음으로 답한다`() {
        val (uc, valuesFile) = opened()
        values.declareOk = false
        write(valuesFile, xml("title" to "A", "done" to "Done", "fresh" to "New"))
        val reloaded = runBlocking { uc.hotReload.applySave(listOf(valuesFile.path), "agent") }
        assertTrue(reloaded is ReloadResult.ResourcesStale, "$reloaded")
        val answer = reloaded.reloadAnswer()
        assertFalse(answer.ok)
        assertEquals(RenderState(UNKNOWN, UNKNOWN), answer.assessment.overall)
        assertEquals(uc.workspace.now.stale, answer.assessment.stale)
        val board = uc.status.boardSnapshot()!!.assessment
        assertEquals(RenderState(YES, UNKNOWN), board.overall)
        assertEquals(answer.assessment.stale, board.stale)
    }

    @Test fun `지금 그림에 실패가 있으면 값이 그대로인 values 저장도 다시 그린다`() {
        val (uc, valuesFile) = opened()
        fx.renderer.exceptions.add("흔들린 렌더")
        val failed = runBlocking { uc.hotReload.applySave(listOf(fx.file.path), "agent") }.reloadAnswer()
        assertFalse(failed.ok)
        assertEquals(RenderState(NO, UNKNOWN), failed.assessment.overall)
        fx.renderer.shown.clear()
        write(valuesFile, "<!-- 다시 -->\n" + xml("title" to "A", "done" to "Done"))
        assertTrue(uc.watch(valuesFile) is ReloadResult.Rendered)
        assertFalse(fx.renderer.shown.isEmpty())
    }

    @Test fun `reload는 바뀐 값이 없어도 다시 그린다`() {
        val (uc, valuesFile) = opened()
        fx.renderer.shown.clear()
        val reloaded = runBlocking { uc.hotReload.applySave(listOf(valuesFile.path), "agent") }
        assertTrue(reloaded is ReloadResult.Rendered, "$reloaded")
        assertFalse(fx.renderer.shown.isEmpty())
        assertNull(uc.workspace.now.stale[StaleReasons.RESOURCES])
    }
}
