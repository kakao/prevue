package prevue.server

import prevue.domain.model.ShowResult
import java.io.File
import java.nio.file.Files
import java.nio.file.attribute.PosixFilePermissions
import java.security.SecureRandom
import java.util.HexFormat
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.condition.EnabledIf
import dev.zacsweers.metro.createGraphFactory
import prevue.inbound.http.bindings.PrevueCheckout
import prevue.outbound.bindings.Closer
import prevue.inbound.http.bindings.EntryHooks
import prevue.outbound.bindings.InfraConfig
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.awaitUntil
import prevue.domain.model.ReloadResult
import prevue.json.Json
import prevue.server.fake.realDispatchers

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@EnabledIf("prevue.server.InfraIntegrationTest#available")
class InfraIntegrationTest {
    private val dir = Files.createTempDirectory("prevue-infra").toFile()
    private lateinit var config: InfraConfig

    @BeforeAll fun up() {
        val (home, app) = PearlFixture.warmup()
        config = PearlFixture.infraConfig(home, app, dir)
    }

    @AfterAll fun down() { dir.deleteRecursively() }

    @Test fun `앱 그래프가 감시 루트와 포트를 엮어 복사본을 그리고 다시 컴파일한다`() = runBlocking {
        val copy = PearlFixture.appCopy(File(dir, "src"))
        val logs = withGraph(config.copy(extraWatch = listOf(copy.parentFile, copy.parentFile))) { graph ->
            val ws = graph.workspace
            assertEquals(":feature:pearl", ws.module.module)
            assertTrue(ws.module.modules.containsAll(listOf(":feature:pearl", ":app")))
            assertEquals(1, ws.watchRoots.count { it.location == copy.parentFile.canonicalPath })
            val custom = File(PearlFixture.dir, "app/src/main/res-common/values")
            assertTrue(ws.watchRoots.any { it.location == custom.canonicalPath })
            graph.startServer()
            val uc = graph
            assertNotNull(uc.status.read().watch)
            assertNotNull(graph.client)
            assertEquals(graph.target.outDir.absolutePath, uc.status.read().engine.out)
            uc.resourcePatches.rememberValues()
            val first = (uc.tabs.openPreview(copy.path, null, emptyMap(), "test") as ShowResult).shot.out
            assertTrue(first.ok, first.message.toString())
            ws.awaitBoardFilled(timeoutMs = 60_000)
            copy.appendText("\n")
            val saved = uc.hotReload.applySave(listOf(copy.path), "test")
            assertTrue(saved is ReloadResult.Rendered, saved.toString())
            assertTrue((saved as ReloadResult.Rendered).result.ok)
            ws.awaitBoardFilled(timeoutMs = 60_000)
        }
        assertEquals("닫음: WatchPool → BootingEngine → HotCompiler", logs.last())
    }

    @Test fun `감시를 끄면 추가 루트를 주어도 감시 포트와 루트가 없다`() = runBlocking {
        val copy = PearlFixture.appCopy(File(dir, "no-watch"))
        val logs = withGraph(config.copy(watching = false, extraWatch = listOf(dir))) { graph ->
            assertTrue(graph.workspace.watchRoots.isEmpty())
            graph.startServer()
            val uc = graph
            assertNull(uc.status.read().watch)
            assertNull(graph.client)
            val engine = graph.renderer.await()
            val stats = uc.status.read().engine
            assertEquals(engine.bootstrapMs, stats.bootstrapMs)
            assertEquals(engine.loaderGen, stats.loaderGen)
            assertEquals(engine.tasksOnLoader, stats.tasksOnLoader)
            assertEquals(engine.outputLocation, stats.out)
            assertEquals(engine.outBytes, stats.outBytes)
            assertEquals(engine.outMaxBytes, stats.outMaxBytes)
            assertEquals(engine.touchModeError, stats.touchModeError)
            val shown = (uc.tabs.openPreview(copy.path, null, emptyMap(), "test") as ShowResult).shot.out
            assertTrue(shown.ok, shown.message.toString())
        }
        assertEquals("닫음: BootingEngine → HotCompiler", logs.last())
    }

    @Test fun `링크로 연 프리뷰는 감시 중인 원본을 저장하면 같은 탭에서 다시 그린다`() = runBlocking {
        val root = File(dir, "linked-src")
        val copy = PearlFixture.appCopy(root)
        val link = Files.createSymbolicLink(File(dir, "LinkedPearl.kt").toPath(), copy.toPath()).toFile()
        withGraph(config.copy(port = 0, extraWatch = listOf(root))) { graph ->
            graph.startServer()
            val entry = graph.entryPoints
            entry.start()
            try {
                awaitUntil("원본 감시 시작") { graph.status.read().watch?.source?.isNotEmpty() == true }
                val opened = graph.tabs.openPreview(link.path, null, emptyMap(), "test") as ShowResult
                assertTrue(opened.shot.out.ok, opened.shot.out.message.toString())
                val ws = graph.workspace
                ws.awaitBoardFilled(timeoutMs = 60_000)
                val key = ws.now.activeTab
                val gen = ws.now.board!!.gen

                copy.appendText(
                    "\n@Preview(widthDp = 24, heightDp = 24, showBackground = true)\n" +
                        "@Composable\nfun WatchedSavePreview() { Box(Modifier.fillMaxSize()) }\n",
                )
                val updated = withTimeout(60_000) {
                    ws.state.first { state ->
                        val board = state.board
                        board != null && board.gen > gen && board.cards.any {
                            it.spec.functionName == "WatchedSavePreview" && it.hasImage(board.gen)
                        }
                    }
                }
                assertEquals(listOf(key), updated.tabs.map { it.key })
                assertEquals(key, updated.activeTab)
            } finally {
                entry.stopInputs()
                entry.awaitStopped()
            }
        }
        Unit
    }

    @Test fun `렌더러 부트의 IO 실패를 수명 주인이 받아 종료 코드 3으로 정리한다`() {
        val apk = File(dir, "broken.ap_").apply { writeText("not an APK") }
        val original = Json.parse(config.resourcesFrom!!.readText()) as Map<*, *>
        val dump = File(dir, "broken-app.json").apply { writeText(Json.str(original + ("resourceApkPath" to apk.path))) }
        val output = runMain(3, "--resources-from", dump.path)
        assertTrue(output.contains("서버 종료 요청: 렌더러를 띄우지 못했다"), output)
        assertTrue(output.contains("닫음: BootingEngine → HotCompiler"), output)
    }

    @Test fun `초기 덤프 읽기 실패는 기존과 같은 종료 코드 1이다`() {
        val output = runMain(1, "--classpath", File(dir, "missing.json").path)
        assertTrue(output.contains("missing.json"), output)
        assertFalse(output.contains("닫음:"), output)
    }

    private fun runMain(exitCode: Int, vararg extra: String): String {
        val output = File(dir, "failed-server.log")
        val args = listOf(
            File(System.getProperty("java.home"), "bin/java").path, "-Djava.awt.headless=true",
            "-cp", System.getProperty("java.class.path"), "prevue.server.MainKt",
            "--classpath", config.classpath.path, "--resources-from", config.resourcesFrom!!.path,
            "--layoutlib", config.layoutlib.path, "--compiler", config.compiler.path, "--bridge", config.bridge.path,
            "--viewer", PearlFixture.viewer!!.path, "--android-jar", config.androidJar!!.path,
            "--out", File(dir, "failed-out").path, "--overlay", File(dir, "failed-overlay").path,
            "--port", "0", "--no-watch",
        ) + extra
        val random = SecureRandom()
        fun hex(size: Int) = HexFormat.of().formatHex(ByteArray(size).also(random::nextBytes))
        val session = Files.createDirectory(dir.toPath().resolve("0-${hex(16)}"),
            PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")))
        val privateFile = PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------"))
        for (name in listOf("agent", "viewer")) {
            Files.writeString(Files.createFile(session.resolve(name), privateFile), hex(32))
        }
        val builder = ProcessBuilder(args).redirectErrorStream(true).redirectOutput(output)
        builder.environment()["PREVUE_SESSION"] = session.toString()
        val process = builder.start()
        try {
            assertTrue(process.waitFor(60, TimeUnit.SECONDS), "실패한 서버가 끝나지 않았다: ${output.readText()}")
            assertEquals(exitCode, process.exitValue(), output.readText())
            return output.readText()
        } finally {
            if (process.isAlive) { process.destroyForcibly(); process.waitFor() }
        }
    }

    private suspend fun withGraph(config: InfraConfig, block: suspend CoroutineScope.(InfraGraph) -> Unit): List<String> {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val logs = CopyOnWriteArrayList<String>()
        val closer = Closer { logs += it }
        try {
            val graph = createGraphFactory<InfraGraph.Factory>().create(config, scope, PrevueCheckout(File(dir, "viewer")), EntryHooks(config.port, prevue.inbound.http.controller.http.RequestAccess { ex, _ -> ex }, {}) {}, closer, realDispatchers)
            scope.block(graph)
        } finally {
            scope.cancel()
            scope.coroutineContext[Job]!!.join()
            closer.close()
            closer.close()
        }
        return logs
    }

    companion object {
        @JvmStatic fun available() = PearlFixture.available()
    }
}
