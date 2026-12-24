package prevue.server

import prevue.application.domain.model.Vacancy
import prevue.application.port.PreviewRepository
import prevue.infrastructure.source.SourcePreviewRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import prevue.watcher.WatchClient
import prevue.watcher.WatchReceiver
import prevue.watcher.WatchQueries
import prevue.watcher.BuildBatch
import prevue.watcher.FileBatch
import prevue.watcher.ObservedFile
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
import prevue.server.fake.Fixture
import prevue.server.fake.awaitUntil
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.observedSource

class HotSwapRunnerTest {
    private val fx = Fixture()
    private val client = FakeClient()
    private val uc = fx.graph(clock = SystemClocks.wall, client = client)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val vm = uc.hotSwap

    init {
        vm.start(scope)
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        uc.workspace.awaitBoardFilled()
        awaitUntil("감시가 붙기") { client.queries.priorityFiles().isNotEmpty() }
    }

    @AfterEach fun tearDown() { scope.cancel(); fx.close() }

    @Test fun `저장 로그 줄은 실측이 읽는 모양이고 핫셋은 보여 주는 파일이다`() {
        vm.start(scope)
        val source = fx.file.observedSource().id
        assertEquals(listOf(source.location), client.queries.priorityFiles())
        val opened = uc.workspace.now.openedAtMs
        assertTrue(client.queries.alreadyShown(source.location, opened))
        assertTrue(!client.queries.alreadyShown(source.location, opened + 60_000))
        val line = firstLog { client.fire(fx.file) }
        assertTrue(Regex("""^reload \[${fx.file.name}]: ok=true detect=-?\d+ms wait=\d+ms compile=(\d+)ms task=\d+ms render=(\d+)ms total=\d+ms saveToScreen=(\d+)ms""").containsMatchIn(line), line)
    }

    @Test fun `컴파일 실패 줄은 실패 표지 뒤에 첫 컴파일 오류를 싣는다`() {
        val other = fx.previewFile("AlsoBroken")
        fx.compiler.broken = setOf(fx.file, other)
        val line = firstLog { client.fire(fx.file, other) }
        assertTrue(line.startsWith("reload [${fx.file.name}, ${other.name}]: ok=false detect="), line)
        val error = line.substringAfter(" COMPILE ")
        assertTrue(error.matches(Regex(""".+\.kt:1:1: error: 가짜 오류""")), line)
        assertEquals(1, Regex("error:").findAll(line).count(), line)
    }

    @Test fun `밖의 빌드는 다 쓰인 뒤에만 남기고 status에 감시 비용이 실린다`() {
        val built = File(fx.root, "app/build/classes").absolutePath
        val line = firstLog {
            client.fireBuild(built, done = false)
            client.fireBuild(built, done = true)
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
            client.fireStructure(created = listOf(fresh))
            awaitUntil("목록에 오기") { uc.status.readPreviewFiles()!!.any { it.file.id == fresh.observedSource().id } }
            client.fire(fx.file)
        }
        assertTrue(line.startsWith("reload [${fx.file.name}]"), line)
    }

    @Test fun `실패한 파일이 있을 때의 생성은 그 파일을 다시 컴파일한다`() {
        fx.compiler.broken = setOf(fx.file)
        assertTrue(firstLog { client.fire(fx.file) }.contains("ok=false"))
        fx.compiler.broken = emptySet()
        val fresh = fx.previewFile("Fresh")
        val line = firstLog { client.fireStructure(created = listOf(fresh)) }
        assertTrue(line.startsWith("reload [${fresh.name}]: ok=true"), line)
        assertEquals(setOf(fx.file, fresh), fx.compiler.compiled.last().toSet())
    }

    @Test fun `열린 파일이 사라졌다 돌아오면 색인과 활성 탭을 함께 복구한다`() {
        runBlocking { uc.watchers.indexPreviewFiles() }
        val source = fx.file.observedSource().id
        val content = fx.file.readText()
        assertTrue(fx.file.delete())
        client.fireStructure(deleted = listOf(fx.file))
        assertEquals(Vacancy.DELETED, uc.workspace.now.activeTabOrNull()?.vacant)
        assertTrue(uc.status.readPreviewFiles()!!.none { it.file.id == source })
        fx.file.writeText(content)
        client.fireStructure(created = listOf(fx.file))
        uc.workspace.awaitBoardFilled()
        assertEquals(source, uc.workspace.now.board!!.file.id)
        assertTrue(uc.status.readPreviewFiles()!!.any { it.file.id == source })
    }

    @Test fun `색인 실패를 저장 결과 다음에 기록하고 다음 변경도 받는다`() {
        val other = FakeClient()
        val repository = SourcePreviewRepository(fx.spec.classPath)
        val broken = object : PreviewRepository by repository {
            override fun outline(text: String, functions: Collection<String>) = error("index failed")
        }
        val graph = fx.graph(client = other, previews = broken, clock = SystemClocks.wall)
        graph.hotSwap.start(scope)
        runBlocking { graph.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        graph.workspace.awaitBoardFilled()
        runBlocking {
            graph.hotSwap.logs.test {
                repeat(2) {
                    other.fire(fx.file)
                    assertTrue(awaitItem().startsWith("reload ["))
                    assertEquals("preview-files: java.lang.IllegalStateException: index failed", awaitItem())
                }
            }
        }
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

private class FakeClient : WatchClient {
    lateinit var queries: WatchQueries
    private lateinit var receiver: WatchReceiver
    override val sourceStats = mapOf("files" to 1)
    override val buildStats = mapOf("watched" to 1)
    override val valueStats = emptyMap<String, Any?>()

    override fun start(scope: CoroutineScope, seeded: Job, queries: WatchQueries, receiver: WatchReceiver) {
        check(!this::receiver.isInitialized)
        this.queries = queries
        this.receiver = receiver
    }

    private fun observed(file: File) = ObservedFile(file.canonicalPath, file.path)

    fun fire(vararg files: File) = runBlocking {
        receiver.sources(FileBatch(files.map(::observed), files.maxOf { it.lastModified() }, System.currentTimeMillis(), System.nanoTime()))
    }

    fun fireStructure(created: List<File> = emptyList(), deleted: List<File> = emptyList()) = runBlocking {
        receiver.sources(FileBatch(emptyList(), System.currentTimeMillis(), System.currentTimeMillis(), System.nanoTime(),
            created.map(::observed), deleted.map(::observed)))
    }

    fun fireBuild(output: String, done: Boolean) = runBlocking {
        receiver.build(BuildBatch(listOf(output), emptyList(), emptyList(), emptyList(), outputsExist = true, done = done))
    }
}
