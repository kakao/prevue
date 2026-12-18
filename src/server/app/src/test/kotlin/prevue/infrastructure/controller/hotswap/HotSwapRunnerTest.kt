package prevue.infrastructure.controller.hotswap

import prevue.application.domain.model.BuildOutput
import prevue.infrastructure.bindings.SystemClocks
import app.cash.turbine.test
import java.io.File
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.CoroutineScope
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.BuildChange
import prevue.server.fake.FakeBuildWatcher
import prevue.server.fake.FakeSourceWatcher
import prevue.server.fake.Fixture
import prevue.server.fake.awaitUntil
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.observedSource

class HotSwapRunnerTest {
    private val fx = Fixture()
    private val sources = FakeSourceWatcher()
    private val builds = FakeBuildWatcher()
    private val uc = fx.graph(clock = SystemClocks.wall, sources = sources, builds = builds)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val vm = uc.hotSwap

    init {
        vm.start(scope)
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        uc.workspace.awaitBoardFilled()
        awaitUntil("감시가 붙기") { sources.hot().isNotEmpty() }
    }

    @AfterEach fun tearDown() = fx.close()

    @Test fun `저장 로그 줄은 실측이 읽는 모양이고 핫셋은 보여 주는 파일이다`() {
        val source = fx.file.observedSource().id
        assertEquals(listOf(source), sources.hot())
        val opened = uc.workspace.now.openedAtMs
        assertTrue(sources.alreadyShown(source, opened))
        assertTrue(!sources.alreadyShown(source, opened + 60_000))
        val line = firstLog { sources.fire(fx.file) }
        assertTrue(Regex("""^reload \[${fx.file.name}]: ok=true detect=-?\d+ms wait=\d+ms compile=(\d+)ms task=\d+ms render=(\d+)ms total=\d+ms saveToScreen=(\d+)ms""").containsMatchIn(line), line)
    }

    @Test fun `컴파일 실패 줄은 실패 표지 뒤에 첫 컴파일 오류를 싣는다`() {
        val other = fx.previewFile("AlsoBroken")
        fx.compiler.broken = setOf(fx.file, other)
        val line = firstLog { sources.fire(fx.file, other) }
        assertTrue(line.startsWith("reload [${fx.file.name}, ${other.name}]: ok=false detect="), line)
        val error = line.substringAfter(" COMPILE ")
        assertTrue(error.matches(Regex(""".+\.kt:1:1: error: 가짜 오류""")), line)
        assertEquals(1, Regex("error:").findAll(line).count(), line)
    }

    @Test fun `밖의 빌드는 다 쓰인 뒤에만 남기고 status에 감시 비용이 실린다`() {
        val built = BuildChange(own = listOf(BuildOutput(File(fx.root, "app/build/classes").absolutePath)), outputsExist = true)
        val line = firstLog {
            builds.fire(built, done = false)
            builds.fire(built, done = true)
        }
        assertTrue(line.startsWith("밖의 변화 own 1 · deps 0 · res 0 · build 0: ok=true"), line)
        val w = uc.status.read().watch!!
        assertEquals(mapOf("files" to 1), w.source)
        assertEquals(mapOf("watched" to 1), w.build)
    }

    @Test fun `생성만 있는 묶음은 저장 → 화면을 돌리지 않고 빠른 열기의 목록만 고친다`() {
        runBlocking { uc.watchers.indexPreviewFiles() }
        val fresh = fx.previewFile("Fresh")
        val line = firstLog {
            sources.fireStructure(created = listOf(fresh))
            awaitUntil("목록에 오기") { uc.status.readPreviewFiles()!!.any { it.file.id == fresh.observedSource().id } }
            sources.fire(fx.file)
        }
        assertTrue(line.startsWith("reload [${fx.file.name}]"), line)
    }

    @Test fun `실패한 파일이 있을 때의 생성은 그 파일을 다시 컴파일한다`() {
        fx.compiler.broken = setOf(fx.file)
        assertTrue(firstLog { sources.fire(fx.file) }.contains("ok=false"))
        fx.compiler.broken = emptySet()
        val fresh = fx.previewFile("Fresh")
        val line = firstLog { sources.fireStructure(created = listOf(fresh)) }
        assertTrue(line.startsWith("reload [${fresh.name}]: ok=true"), line)
        assertEquals(setOf(fx.file, fresh), fx.compiler.compiled.last().toSet())
    }

    private fun firstLog(act: () -> Unit): String {
        lateinit var line: String
        runBlocking {
            vm.logs.test {
                act()
                line = awaitItem()
                expectNoEvents()
            }
        }
        return line
    }
}
