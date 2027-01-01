package prevue.application.service

import java.io.File
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.ReloadResult
import prevue.domain.model.RenderFact
import prevue.domain.model.SourceChange
import prevue.domain.model.WaitResult
import prevue.domain.policy.StaleReasons
import prevue.server.fake.Fixture
import prevue.server.fake.TestGraph
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.observedSource

class FailedSourcesTest {
    private val fx = Fixture()
    private val other = fx.previewFile("Other", 1)

    @AfterEach fun tearDown() = fx.close()

    private fun opened(): TestGraph = fx.graph().also { uc ->
        listOf(fx.file, other).forEach { it.setLastModified(1_000) }
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        uc.workspace.awaitBoardFilled()
    }

    private var saved = 20_000_000L
    private fun touch(file: File, text: String = file.readText() + "// 고침\n") { file.writeText(text); saved += 1_000; file.setLastModified(saved) }

    private fun TestGraph.watch(file: File): ReloadResult = runBlocking {
        hotReload.applySave(listOf(file.path), "watch", SourceChange(listOf(file.observedSource()), file.lastModified(), System.currentTimeMillis(), System.nanoTime()))
    }

    private fun TestGraph.await(vararg files: File, timeoutMs: Long = 2_000): WaitResult =
        runBlocking { renderWait.awaitRender(files.map(File::getPath), timeoutMs) }

    private fun TestGraph.failed(): TestGraph = also {
        fx.compiler.broken = setOf(fx.file)
        touch(fx.file)
        assertTrue(watch(fx.file) is ReloadResult.CompileFailed)
        assertTrue(await(fx.file) is WaitResult.CompileFailed)
    }

    @Test fun `저장 때 함께 빠진 새 파일과 시드 중 시드만 실패로 남겨 재시도한다`() {
        val uc = opened()
        val half = fx.previewFile("Half", 1)
        val built = System.currentTimeMillis() + 10_000
        other.setLastModified(built + 1_000)
        fx.compiler.built = mapOf(":app" to built)
        uc.workspace.noteCreated(listOf(half.observedSource().id), emptyList())
        runBlocking { uc.watchers.noteBehindBuild() }
        half.setLastModified(built + 2_000)
        fx.compiler.broken = setOf(half, other)

        repeat(2) {
            touch(fx.file)
            assertTrue(uc.watch(fx.file) is ReloadResult.Rendered)
            uc.workspace.awaitBoardFilled()
            val failure = uc.status.read().stale.getValue(StaleReasons.COMPILE)
            assertEquals(listOf(other.path), failure.files)
            assertTrue(failure.message!!.text.contains(other.path))
            assertEquals(RenderFact.UNKNOWN, uc.status.boardSnapshot()!!.assessment.overall.fresh)
            val board = uc.await(fx.file) as WaitResult.BoardDone
            assertEquals(RenderFact.UNKNOWN, RenderWait.Assessment(board).render.overall.fresh)
            assertTrue(uc.await(other) is WaitResult.CompileFailed)
        }
        assertEquals(listOf(fx.file, other), fx.compiler.compiled.dropLast(1).last())
        fx.compiler.built = mapOf(":app" to built + 5_000)
        touch(fx.file)
        uc.watch(fx.file)
        assertEquals(listOf(fx.file), fx.compiler.compiled.last())
        assertNull(uc.status.read().stale[StaleReasons.COMPILE])
    }

    @Test fun `실패한 시드를 하나씩 지우면 남은 파일의 오류만 알리고 마지막 경고를 걷는다`() {
        val second = fx.previewFile("Second", 1)
        val uc = opened()
        val built = System.currentTimeMillis() + 10_000
        val seeds = listOf(other, second)
        seeds.forEach { it.setLastModified(built + 1_000) }
        fx.compiler.built = mapOf(":app" to built)
        fx.compiler.broken = seeds.toSet()
        runBlocking { uc.watchers.noteBehindBuild() }
        touch(fx.file)
        assertTrue(uc.watch(fx.file) is ReloadResult.Rendered)
        uc.workspace.awaitBoardFilled()

        fun remove(file: File) {
            val change = SourceChange(emptyList(), 0, 0, 0, deleted = listOf(file.observedSource()))
            assertTrue(file.delete())
            runBlocking { uc.watchers.applySources(change, { error(it) }, { error("삭제만으로 다시 그렸다") }) }
        }

        remove(other)
        val remaining = uc.status.read().stale.getValue(StaleReasons.COMPILE)
        assertEquals(listOf(second.path), remaining.files)
        assertTrue(remaining.message!!.text.contains(second.path))
        assertTrue(uc.await(second) is WaitResult.CompileFailed)
        remove(second)
        assertNull(uc.status.read().stale[StaleReasons.COMPILE])
        assertTrue(uc.workspace.now.failedSources.isEmpty())
        assertTrue(uc.await(fx.file) is WaitResult.BoardDone)
    }

    @Test fun `고쳐 저장한 파일의 옛 실패로 답하지 않고 새 컴파일을 기다린다`() {
        val uc = opened().failed()
        fx.compiler.broken = emptySet()
        touch(fx.file)
        runBlocking {
            val waiting = async(start = CoroutineStart.UNDISPATCHED) { uc.renderWait.awaitRender(listOf(fx.file.path), 5_000) }
            assertFalse(waiting.isCompleted, "컴파일 전에 답했다")
            uc.watch(fx.file)
            assertTrue(waiting.await() is WaitResult.BoardDone)
        }
    }

    @Test fun `실패한 공용 파일을 고치면 보드 파일을 기다려도 옛 실패와 옛 그림으로 답하지 않는다`() {
        val uc = opened()
        fx.compiler.broken = setOf(other)
        touch(other)
        uc.watch(other)
        assertTrue(uc.await(fx.file) is WaitResult.CompileFailed)
        touch(other)
        assertTrue(uc.await(fx.file, timeoutMs = 200) is WaitResult.TimedOut)
    }

    @Test fun `실패한 파일은 다른 파일을 저장할 때 함께 다시 컴파일한다`() {
        val uc = opened().failed()
        fx.compiler.broken = emptySet()
        touch(other)
        assertTrue(uc.watch(other) is ReloadResult.Rendered)
        assertEquals(setOf(other, fx.file), fx.compiler.compiled.last().toSet())
        assertTrue(uc.await(fx.file, other) is WaitResult.BoardDone)
        assertNull(uc.workspace.now.stale[StaleReasons.COMPILE])
    }

    @Test fun `여전히 깨진 파일은 빼고 그리되 실패로 답한다`() {
        val uc = opened().failed()
        touch(other)
        assertTrue(uc.watch(other) is ReloadResult.Rendered)
        assertEquals(listOf(other), fx.compiler.compiled.last())
        val answer = uc.await(fx.file, other)
        assertTrue(answer is WaitResult.CompileFailed, "$answer")
        assertEquals(setOf(fx.file.path), (answer as WaitResult.CompileFailed).failure.sources.map { it.location }.toSet())
        assertEquals(listOf(fx.file.path), uc.workspace.now.stale.getValue(StaleReasons.COMPILE).files)
    }

    @Test fun `새 파일이 생기면 실패한 파일을 함께 다시 컴파일하고 실패가 없으면 컴파일하지 않는다`() {
        val uc = opened()
        val made = fx.previewFile("Made", 1)
        val created = SourceChange(emptyList(), made.lastModified(), System.currentTimeMillis(), System.nanoTime(), listOf(made.observedSource()))
        assertNull(runBlocking { uc.hotReload.applyCreated(created) })
        uc.failed()
        fx.compiler.broken = emptySet()
        uc.workspace.noteCreated(listOf(made.observedSource().id), emptyList())
        assertTrue(runBlocking { uc.hotReload.applyCreated(created) } is ReloadResult.Rendered)
        assertEquals(setOf(made, fx.file), fx.compiler.compiled.last().toSet())
    }

    @Test fun `오류 앞의 내용으로 되돌린 저장도 실패를 닫는다`() {
        val uc = opened()
        val before = fx.file.readText()
        uc.failed()
        fx.compiler.broken = emptySet()
        touch(fx.file, before)
        uc.watch(fx.file)
        assertTrue(uc.await(fx.file) is WaitResult.BoardDone)
    }

    @Test fun `Gradle이 뒤에 빌드한 파일은 다시 컴파일하지 않고 실패도 닫는다`() {
        val uc = opened().failed()
        fx.compiler.built = mapOf(":app" to fx.file.lastModified() + 10_000)
        touch(other)
        uc.watch(other)
        assertEquals(listOf(other), fx.compiler.compiled.last())
        assertTrue(uc.await(fx.file) is WaitResult.BoardDone)
    }

    @Test fun `함께 실패한 파일 중 하나를 열며 컴파일하면 그 파일의 옛 시각이 기다림을 막지 않는다`() {
        val uc = opened()
        fx.compiler.broken = setOf(other)
        listOf(fx.file, other).forEach(::touch)
        runBlocking { uc.hotReload.applySave(listOf(fx.file.path, other.path), "watch") }
        touch(fx.file)
        fx.compiler.built = mapOf(":app" to 10_000_000L)
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        assertEquals(mapOf(other.path to other.lastModified()), uc.workspace.now.lastCompileFailure?.read?.mapKeys { it.key.location })
        assertTrue(uc.await(fx.file) is WaitResult.BoardDone)
        assertTrue(uc.await(other) is WaitResult.CompileFailed)
    }

    @Test fun `실패한 파일의 이름을 바꾸면 없는 경로 대신 새 파일을 컴파일하고 실패를 닫는다`() {
        val uc = opened()
        fx.compiler.broken = setOf(other)
        touch(other)
        uc.watch(other)
        val renamed = File(other.parentFile, "Renamed.kt").also { other.renameTo(it) }
        val created = SourceChange(emptyList(), renamed.lastModified(), System.currentTimeMillis(), System.nanoTime(), listOf(renamed.observedSource()))
        assertTrue(runBlocking { uc.hotReload.applyCreated(created) } is ReloadResult.Rendered)
        assertEquals(listOf(renamed), fx.compiler.compiled.last())
        assertNull(uc.workspace.now.stale[StaleReasons.COMPILE])
    }

    @Test fun `빈 탭을 되살려도 여전히 깨진 파일의 실패는 남는다`() {
        val uc = opened()
        val text = fx.file.readText()
        touch(fx.file, "package demo\n")
        uc.watch(fx.file)
        fx.compiler.broken = setOf(other)
        touch(other)
        uc.watch(other)
        touch(fx.file, text)
        assertTrue(uc.watch(fx.file) is ReloadResult.Rendered)
        assertTrue(uc.await(fx.file, other) is WaitResult.CompileFailed)
    }

    @Test fun `지운 파일의 실패는 남지 않는다`() {
        val uc = opened()
        fx.compiler.broken = setOf(other)
        touch(other)
        uc.watch(other)
        other.delete()
        assertTrue(uc.await(fx.file) is WaitResult.BoardDone)
    }
}
