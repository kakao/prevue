package prevue.application.service

import prevue.application.service.HotReload.Companion.reloadAnswer
import prevue.domain.model.BuildOutput
import prevue.server.fake.observedSource
import java.io.File
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.future.future
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import prevue.domain.model.ExternalResult
import prevue.domain.model.WaitResult
import prevue.domain.policy.buildPending
import prevue.domain.model.BuildChange
import prevue.domain.model.FailureKind
import prevue.server.fake.FakeClock
import prevue.server.fake.Fixture
import prevue.server.fake.awaitBoardFilled

class ExternalBuildRecoveryTest {
    private val fx = Fixture()
    private val built get() = BuildChange(own = listOf(BuildOutput(File(fx.root, "app/build/classes").absolutePath)), outputsExist = true)

    @AfterEach fun tearDown() = fx.close()

    private fun opened() = fx.graph(FakeClock()).also {
        fx.file.setLastModified(1)
        runBlocking { it.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        it.workspace.awaitBoardFilled()
    }

    @Test fun `완료된 옛 보드가 있어도 빌드 대기 중 wait는 복구를 기다린다`() = runBlocking {
        val uc = opened()
        uc.externalBuilds.applyBuild(built, done = false)
        val waiting = fx.scope.future(start = CoroutineStart.UNDISPATCHED) { uc.renderWait.awaitRender(listOf(fx.file.path), 5_000) }
        assertFalse(waiting.isDone)
        assertTrue(uc.workspace.now.buildPending)
        uc.externalBuilds.applyBuild(built, done = true)
        assertTrue(RenderWait.Assessment(waiting.get(5, TimeUnit.SECONDS)).ok)
        assertFalse(uc.workspace.now.buildPending)
    }

    @Test fun `갱신이 끝나지 않으면 실패한 프리뷰 대신 빌드 대기 시간 초과를 답한다`() = runBlocking {
        val uc = opened()
        uc.externalBuilds.applyBuild(built, done = false)
        val result = uc.renderWait.awaitRender(listOf(fx.file.path), 20) as WaitResult.TimedOut
        assertTrue(result.buildPending)
        assertTrue(result.stale.getValue("build").pending)
        assertFalse(result.stale.getValue("build").remedy.text.contains("재시작"))
    }

    @Test fun `새 산출물에 프리뷰 클래스가 없으면 옛 성공을 보존하고 다음 변경에서 복구한다`() = runBlocking {
        val uc = opened()
        val before = uc.workspace.now.lastResult
        val shown = fx.renderer.shown.size
        val name = uc.workspace.now.current!!.fqn.substringBeforeLast('.')
        fx.compiler.unbuilt = setOf(name)
        assertEquals(ExternalResult.BuildPending, uc.externalBuilds.applyBuild(built, done = true))
        assertSame(before, uc.workspace.now.lastResult)
        assertEquals(shown, fx.renderer.shown.size)
        assertTrue(uc.workspace.now.stale.getValue("build").message!!.text.contains(name))
        assertTrue(uc.renderWait.awaitRender(listOf(fx.file.path), 20) is WaitResult.TimedOut)
        fx.compiler.unbuilt = emptySet()
        assertTrue((uc.externalBuilds.applyBuild(built, done = true) as ExternalResult.Redrawn).result.ok)
        assertTrue(RenderWait.Assessment(uc.renderWait.awaitRender(listOf(fx.file.path), 5_000)).ok)
    }

    @Test fun `외부 빌드 직후 렌더에서 클래스를 못 찾아도 성공한 보드를 실패로 바꾸지 않는다`() = runBlocking {
        val uc = opened()
        val before = uc.workspace.now.lastResult
        val generation = uc.workspace.now.board!!.gen
        fx.renderer.failures += FailureKind.NOT_FOUND
        assertEquals(ExternalResult.BuildPending, uc.externalBuilds.applyBuild(built, done = true))
        assertSame(before, uc.workspace.now.lastResult)
        assertEquals(generation, uc.workspace.now.board!!.gen)
        assertTrue(uc.workspace.now.stale.getValue("build").pending)
        assertTrue((uc.externalBuilds.applyBuild(built, done = true) as ExternalResult.Redrawn).result.ok)
    }

    @Test fun `빌드 대기 중 새 소스 컴파일 오류는 기다리는 wait에 바로 전달한다`() = runBlocking {
        val uc = opened()
        uc.externalBuilds.applyBuild(built, done = false)
        val waiting = fx.scope.future(start = CoroutineStart.UNDISPATCHED) { uc.renderWait.awaitRender(listOf(fx.file.path), 5_000) }
        assertFalse(waiting.isDone)
        fx.compiler.ok = false
        uc.hotReload.applySave(listOf(fx.file.path), "test")
        assertTrue(waiting.get(1, TimeUnit.SECONDS) is WaitResult.CompileFailed)
    }

    @Test fun `빌드 뒤 실제 렌더 오류는 갱신 대기로 숨기지 않는다`() = runBlocking {
        val uc = opened()
        uc.externalBuilds.applyBuild(built, done = false)
        fx.renderer.exceptions += "java.lang.IllegalStateException: actual failure"
        val result = uc.externalBuilds.applyBuild(built, done = true) as ExternalResult.Redrawn
        assertFalse(result.result.ok)
        assertFalse(uc.workspace.now.buildPending)
        val waiting = uc.renderWait.awaitRender(listOf(fx.file.path), 5_000)
        assertFalse(RenderWait.Assessment(waiting).ok)
        assertTrue(waiting is WaitResult.BoardDone)
        assertFalse(uc.workspace.now.stale.getValue("build").remedy.text.contains("재시작"))
    }

    @Test fun `직접 reload로 새 소스를 컴파일하면 클래스 갱신 대기를 닫는다`() = runBlocking {
        val uc = opened()
        fx.renderer.failures += FailureKind.NOT_FOUND
        uc.externalBuilds.applyBuild(built, done = true)
        assertTrue(uc.workspace.now.buildPending)
        assertTrue(uc.hotReload.applySave(listOf(fx.file.path), "reload").reloadAnswer().ok)
        assertFalse(uc.workspace.now.buildPending)
        assertTrue(RenderWait.Assessment(uc.renderWait.awaitRender(listOf(fx.file.path), 5_000)).ok)
    }

    @Test fun `외부 빌드와 관계없는 클래스 누락은 즉시 실패한다`() = runBlocking {
        val uc = fx.graph(FakeClock())
        fx.renderer.failures += FailureKind.NOT_FOUND
        val result = uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test")
        assertFalse(result.ok)
        assertFalse(uc.workspace.now.buildPending)
    }

    @Test fun `밖의 빌드가 끝나 산출물이 바뀌면 갤러리의 못 그린 기록을 잊는다`() = runBlocking {
        val uc = opened()
        val other = File(fx.srcRoot, "demo/Other.kt")
        uc.galleryShots.fail(other.observedSource().id, 3, 1)
        uc.externalBuilds.applyBuild(built, done = false)
        assertEquals(setOf(1), uc.galleryShots.kept(other.observedSource().id)!!.failedAt.keys)
        uc.externalBuilds.applyBuild(BuildChange(resources = listOf(File(fx.root, "app/src/main/res/values/x.xml").absolutePath), outputsExist = true), done = true)
        assertEquals(setOf(1), uc.galleryShots.kept(other.observedSource().id)!!.failedAt.keys)
        uc.externalBuilds.applyBuild(built, done = true)
        assertEquals(emptySet<Int>(), uc.galleryShots.kept(other.observedSource().id)!!.failedAt.keys)
    }
}
