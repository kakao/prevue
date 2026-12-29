package prevue.infrastructure.source

import prevue.server.fake.observedSource
import prevue.application.domain.model.ModuleGraph

import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import kotlin.concurrent.thread
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import prevue.application.domain.model.FileMatch
import prevue.application.lang.PrevueDispatchers
import prevue.server.fake.realDispatchers

class ProjectFilesTest {
    private fun repo(): Pair<File, File> {
        val root = Files.createTempDirectory("projfiles").toFile().apply { deleteOnExit() }
        val src = File(root, "app/src/main/java").apply { mkdirs() }
        File(src, "Main.kt").writeText("")
        return root to src
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    @AfterEach fun tearDown() = runBlocking { scope.coroutineContext.job.cancelAndJoin() }

    private fun graph(src: File) = ModuleGraph.single(":app", listOf(src.sourceRoot()), emptyList())

    private fun files(root: File, src: File) = ProjectFiles(root, graph(src), realDispatchers, scope, emptyList())

    private fun built(root: File, src: File) = files(root, src).also { f -> runBlocking { withTimeout(5_000) { f.sourceFiles() } } }

    @Test fun `경로로 쓸 수 없는 이름은 없는 파일이다 — 사용자가 넘긴 대상이 서버 오류가 되지 않는다`() {
        val (root, src) = repo()
        val files = files(root, src)
        val bad = File(src, "a\u0000b.kt")
        assertNull(files.modifiedAt(bad))
        assertFalse(files.has(bad))
        assertNull(files.read(bad))
    }

    @Test fun `시작한 뒤 생긴 링크는 링크 이름으로 찾고 지우면 후보를 걷는다`() {
        val (root, src) = repo()
        val files = built(root, src)
        val source = File(src, "Main.kt")
        val link = Files.createSymbolicLink(File(src, "Alias.kt").toPath(), source.toPath()).toFile()
        val observed = link.observedSource()

        assertEquals(source.observedSource().id, files.find(link.path))
        assertTrue(files.update(listOf(observed), emptyList()))
        assertEquals(listOf(link.absolutePath), files.candidates("Alias.kt"))

        assertTrue(link.delete())
        assertNull(files.find(link.path))
        assertTrue(files.update(emptyList(), listOf(observed)))
        assertTrue(files.candidates("Alias.kt").isEmpty())
        assertEquals(listOf(source.absolutePath), files.candidates("Main.kt"))
    }

    @Test fun `처음 걸은 파일 중 모듈 소스를 카탈로그와 이름 찾기에 쓴다`() {
        val (root, src) = repo()
        File(root, "app/src/main/java-other/Main.kt").apply { parentFile.mkdirs(); writeText("") }
        val main = File(src, "Main.kt")
        val files = built(root, src)

        assertEquals(listOf(main.observedSource().id), runBlocking { files.sourceFiles() }.map { it.id })
        assertEquals(FileMatch.Path(main.absolutePath), files.resolve("Main.kt"))
    }

    @Test fun `띄운 뒤 만든 파일을 푼다`() {
        val (root, src) = repo()
        val files = built(root, src)
        val card = File(src, "ui/Card.kt").apply { parentFile.mkdirs(); writeText("") }
        assertEquals(emptyList<String>(), files.candidates("Card.kt"))
        assertTrue(files.update(listOf(card.observedSource()), emptyList()))
        assertEquals(listOf(card.absolutePath), files.candidates("Card.kt"))
        val index = files.index()!!
        assertEquals(listOf("app/src/main/java"), index.roots)
        assertEquals(mapOf("Main.kt" to listOf("app/src/main/java/Main.kt"), "Card.kt" to listOf("app/src/main/java/ui/Card.kt")), index.files)
        assertEquals(setOf("Main.kt", "Card.kt"), runBlocking { files.sourceFiles() }.map { it.name }.toSet())
    }

    @Test fun `지운 파일은 빠지고 같은 알림은 바뀜이 아니다`() {
        val (root, src) = repo()
        val files = built(root, src)
        val main = File(src, "Main.kt")
        assertFalse(files.update(listOf(main.observedSource()), emptyList()))
        main.delete()
        assertTrue(files.update(emptyList(), listOf(main.observedSource())))
        assertEquals(emptyList<String>(), files.candidates("Main.kt"))
        assertFalse(files.update(listOf(File(root, "notes.md").observedSource(), File("/elsewhere/X.kt").observedSource()), emptyList()))
    }

    @Test fun `짓는 중의 알림은 걷기가 끝난 뒤에 얹는다 — 걷기가 못 본 바뀜도 남는다`() {
        val (root, src) = repo()
        val gate = CountDownLatch(1)
        val io = Executors.newSingleThreadExecutor()
        try {
            io.execute { gate.await() }
            val files = ProjectFiles(root, graph(src), PrevueDispatchers(io.asCoroutineDispatcher(), Dispatchers.Default), scope, emptyList())
            val late = File(src, "Late.kt").apply { writeText("") }
            val main = File(src, "Main.kt")
            val t = thread { repeat(500) { files.update(listOf(late.observedSource()), emptyList()) } }
            t.join()
            late.delete()
            main.delete()
            assertFalse(files.update(emptyList(), listOf(main.observedSource())))
            File(src, "Main.kt").writeText("")
            assertNull(files.index())
            gate.countDown()
            runBlocking { withTimeout(5_000) { files.sourceFiles() } }
            assertEquals(listOf(late.absolutePath), files.candidates("Late.kt"))
            assertEquals(emptyList<String>(), files.candidates("Main.kt"))
        } finally {
            io.shutdownNow()
        }
    }

    @Test fun `심링크를 거친 루트에도 감시의 정규 경로를 맞춘다`() {
        val real = Files.createTempDirectory("projreal").toFile().apply { deleteOnExit() }
        val root = File(real.parentFile, "projlink-${System.nanoTime()}").apply { deleteOnExit() }
        Files.createSymbolicLink(root.toPath(), real.toPath())
        val src = File(root, "app/src/main/java").apply { mkdirs() }
        val files = built(root, src)
        val card = File(src, "Card.kt").apply { writeText("") }
        assertTrue(files.update(listOf(card.canonicalFile.observedSource()), emptyList()))
        assertEquals(listOf(card.absolutePath), files.candidates("Card.kt"))
    }

    @Test fun `걷기가 안 보는 디렉터리의 파일은 싣지 않는다`() {
        val (root, src) = repo()
        val files = built(root, src)
        val gen = File(root, "app/build/generated/Gen.kt").apply { parentFile.mkdirs(); writeText("") }
        assertFalse(files.update(listOf(gen.observedSource()), emptyList()))
        assertEquals(emptyList<String>(), files.candidates("Gen.kt"))
    }

    @Test fun `짓기가 취소되면 기다리던 쪽도 곧바로 취소를 받는다`() {
        val (root, src) = repo()
        val gate = CountDownLatch(1)
        val io = Executors.newSingleThreadExecutor()
        val building = CoroutineScope(Job())
        try {
            io.execute { gate.await() }
            val files = ProjectFiles(root, graph(src), PrevueDispatchers(io.asCoroutineDispatcher(), Dispatchers.Default), building, emptyList())
            val waiting = scope.async(start = CoroutineStart.UNDISPATCHED) { files.sourceFiles() }
            assertFalse(waiting.isCompleted)
            building.cancel()
            gate.countDown()
            assertCancelled { waiting.await() }
            assertCancelled { files.sourceFiles() }
            assertNull(files.index())
            assertFalse(files.update(listOf(File(src, "Main.kt").observedSource()), emptyList()))
        } finally {
            gate.countDown()
            io.shutdownNow()
        }
    }

    @Test fun `짓기가 실패하면 기다리던 쪽이 색인을 짓지 못했다는 실패를 받는다`() {
        val (root, src) = repo()
        val unreadable = object : File(root.path) {
            override fun listFiles(): Array<File> = throw IOException("폴더를 읽지 못했다")
        }
        val files = files(unreadable, src)
        val failed = assertThrows(IllegalStateException::class.java) { runBlocking { withTimeout(5_000) { files.sourceFiles() } } }
        assertEquals("소스 색인을 짓지 못했다", failed.message)
        assertNull(files.index())
    }

    private fun assertCancelled(wait: suspend () -> Unit) {
        val failed = assertThrows(CancellationException::class.java) { runBlocking { withTimeout(5_000) { wait() } } }
        assertFalse(failed is TimeoutCancellationException) { "기다리던 쪽이 풀리지 않았다: $failed" }
    }
}
