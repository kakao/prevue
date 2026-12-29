package prevue.application.service

import prevue.server.fake.realDispatchers
import prevue.infrastructure.source.watchRoot
import prevue.infrastructure.source.sourceRoot
import prevue.infrastructure.source.resourceRoot
import prevue.infrastructure.source.ProjectFiles
import prevue.server.fake.asSourceFile
import prevue.infrastructure.bindings.SystemClocks
import java.io.File
import java.nio.file.Files
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import prevue.application.domain.model.Board
import prevue.application.domain.model.CardResult
import prevue.application.domain.model.CardWrite
import prevue.application.domain.model.ModuleGraph
import prevue.application.domain.model.ModuleInfo
import prevue.application.domain.model.ModuleNode
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.Verbatim
import prevue.server.fake.FakeClock
import prevue.infrastructure.store.InMemoryWorkspaceStore

class WorkspaceTest {
    private fun workspace(roots: List<File> = emptyList()) = Workspace(ModuleInfo("/r", ":a", "debug", "a", null, null), FakeClock(),
        ModuleGraph.single(":a", emptyList(), emptyList()), roots.map(File::watchRoot).distinct(), InMemoryWorkspaceStore(), SystemClocks.monotonic)

    @Test fun `링크를 거친 날 경로로 감시 루트를 넘겨도 그 안의 파일을 품는다`() = runBlocking {
        val folder = Files.createTempDirectory("prevue-hosts").toFile()
        try {
            val real = File(folder, "real/src").apply { mkdirs() }
            val link = Files.createSymbolicLink(File(folder, "link").toPath(), real.parentFile.toPath()).toFile()
            val ws = workspace(listOf(File(link, "src"), real))
            val sources = ProjectFiles(folder, ws.graph, realDispatchers, this, ws.watchRoots)
            assertTrue(sources.source(sources.identify(File(link, "src/A.kt").path)).hosted)
            assertTrue(sources.source(sources.identify(File(real, "A.kt").path)).hosted)
            assertFalse(sources.source(sources.identify(File(folder, "other/A.kt").path)).hosted)
            assertEquals(listOf(real.watchRoot()), ws.watchRoots)
        } finally { File(folder, "link").delete(); folder.deleteRecursively() }
    }

    @Test fun `감시 루트가 없어도 링크 경로 소스 루트로 만든 그래프의 파일을 품는다`() = runBlocking {
        val folder = Files.createTempDirectory("prevue-hosts").toFile()
        try {
            val real = File(folder, "real/src").apply { mkdirs() }
            val link = Files.createSymbolicLink(File(folder, "link").toPath(), real.parentFile.toPath()).toFile()
            val ws = Workspace(ModuleInfo("/r", ":a", "debug", "a", null, null), FakeClock(),
                ModuleGraph.single(":a", listOf(File(link, "src").sourceRoot()), emptyList()), emptyList(), InMemoryWorkspaceStore(), SystemClocks.monotonic)
            val sources = ProjectFiles(folder, ws.graph, realDispatchers, this, ws.watchRoots)
            assertTrue(sources.source(sources.identify(File(real, "A.kt").path)).hosted)
            assertTrue(sources.source(sources.identify(File(link, "src/A.kt").path)).hosted)
            assertFalse(sources.source(sources.identify(File(folder, "other/A.kt").path)).hosted)
        } finally { File(folder, "link").delete(); folder.deleteRecursively() }
    }

    @Test fun `프로젝트 안은 저장소 · 저장소 밖 모듈의 소스와 리소스 루트 · 더한 폴더다`() = runBlocking {
        val base = Files.createTempDirectory("prevue-scope").toFile()
        try {
            val dirs = listOf("repo", "included/src", "included/res", "watched", "added", "repo-evil").map { File(base, it).apply { mkdirs() } }
            val (repo, src, resources, watched, added) = dirs
            val graph = ModuleGraph(":a", listOf(ModuleNode(":a", listOf(src.sourceRoot()), emptyList(), resRoots = listOf(resources.resourceRoot()))))
            val sources = ProjectFiles(repo, graph, realDispatchers, this, listOf(watched.watchRoot()), listOf(added))
            fun holds(file: File) = sources.inProject(sources.identify(file.path))
            for (dir in listOf(repo, src, resources, watched, added)) assertTrue(holds(File(dir, "x/A.kt")), dir.path)
            for (file in listOf(File(base, "A.kt"), File(dirs.last(), "A.kt"), File(repo, "../A.kt"), File(src.parentFile, "A.kt"))) assertFalse(holds(file), file.path)
        } finally { base.deleteRecursively() }
    }

    @Test fun `줄 밖의 카드 기록이 동시에 와도 하나도 잃지 않는다`() {
        val ws = workspace()
        val many = (0 until 64).map { PreviewSpec("com.x.P$it", "P$it", emptyMap(), null, it) }
        val opened = many.indices.fold(Board.open(File("A.kt").asSourceFile(), many, 0)) { board, i -> board.begin(i, CardWrite(i.toLong(), 0)) }
        runBlocking { ws.exclusive { it.openBoard(opened) } }
        val pool = Executors.newFixedThreadPool(8)
        val go = CountDownLatch(1)
        try {
            val jobs = many.indices.map { i -> pool.submit { go.await(); ws.recordCard(opened.epoch, i, opened.cards[i].writing!!, CardResult.WriteFailed(i, Verbatim("x$i"))) } }
            go.countDown()
            jobs.forEach { it.get(5, TimeUnit.SECONDS) }
        } finally { pool.shutdown() }
        assertEquals(many.indices.toList(), ws.now.board!!.cards.mapNotNull { (it.result as? CardResult.WriteFailed)?.index })
    }

    @Test fun `줄이 끝난 편집기로는 쓰지 못한다`() {
        val ws = workspace()
        val leaked = runBlocking { ws.exclusive { it } }
        assertThrows<IllegalStateException> { leaked.openBoard(null) }
    }
}
