package prevue.inbound.watcher

import app.cash.turbine.ReceiveTurbine
import app.cash.turbine.test
import java.io.File
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class PollingSourceWatcherTest {
    @TempDir lateinit var directory: Path

    private fun File.observedSource() = ObservedFile(canonicalPath, path)

    private suspend fun PollingSourceWatcher.awaitFirstTick() = kotlinx.coroutines.withTimeout(5_000) {
        samples.first { it.isNotEmpty() }
    }

    private fun PollingSourceWatcher.watch(
        hot: () -> List<File> = { emptyList() }, shown: (File, Long) -> Boolean = { _, _ -> false },
        only: (FileBatch) -> Boolean, validate: suspend ReceiveTurbine<FileBatch>.() -> Unit,
    ) =
        runBlocking {
            changes({ hot().map { it.path } }, { id, mtime -> shown(File(id), mtime) }).filter(only).test(timeout = 5.seconds) {
                awaitFirstTick()
                validate()
                cancelAndIgnoreRemainingEvents()
            }
        }

    @Test fun `새 파일과 지운 파일을 저장과 갈라 알린다`() {
        val root = directory.toFile().canonicalFile
        val old = File(root, "a/Old.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        PollingSourceWatcher(System::nanoTime, System::currentTimeMillis, listOf(root), kotlinx.coroutines.Dispatchers.IO).watch(only = { it.created.isNotEmpty() || it.deleted.isNotEmpty() }) {
            val fresh = File(root, "a/New.kt").apply { writeText("package a\n") }
            val c1 = awaitItem()
            assertEquals(listOf(fresh.observedSource()), c1.created)
            assertEquals(emptyList<ObservedFile>(), c1.files)

            val nested = File(root, "b/c/Deep.kt").apply { parentFile.mkdirs(); writeText("package c\n") }
            assertEquals(listOf(nested.observedSource()), awaitItem().created)

            old.delete()
            val c3 = awaitItem()
            assertEquals(listOf(old.observedSource()), c3.deleted)
            assertEquals(emptyList<ObservedFile>(), c3.files)
        }
    }

    @Test fun `보여 주는 파일의 제자리 덮어쓰기를 저장으로 알린다`() {
        val root = directory.toFile().canonicalFile
        val shown = File(root, "a/Shown.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        PollingSourceWatcher(System::nanoTime, System::currentTimeMillis, listOf(root), kotlinx.coroutines.Dispatchers.IO).apply { periodMs = 60_000 }.watch({ listOf(shown) }, only = { it.files.isNotEmpty() }) {
            overwrite(shown)
            val c = awaitItem()
            assertEquals(listOf(shown.observedSource()), c.files)
            assertEquals(emptyList<ObservedFile>(), c.created)
        }
    }

    @Test fun `끊어진 링크의 삭제는 가리키던 소스 식별자를 싣는다`() {
        val root = directory.toFile().canonicalFile
        val watched = File(root, "watched").apply { mkdir() }
        val original = File(root, "Target.kt").apply { writeText("package demo\n") }
        val link = Files.createSymbolicLink(File(watched, "Alias.kt").toPath(), original.toPath()).toFile()
        val before = link.observedSource()
        val watcher = PollingSourceWatcher(System::nanoTime, System::currentTimeMillis, listOf(watched), kotlinx.coroutines.Dispatchers.IO)
        watcher.watch(only = { it.deleted.isNotEmpty() }) {
            assertTrue(original.delete())
            assertTrue(link.delete())
            val change = awaitItem()
            assertEquals(listOf(before), change.deleted)
            assertTrue(change.files.isEmpty())
        }
    }

    @Test fun `같은 XML을 가리키는 두 리소스 경로의 저장을 함께 알린다`() {
        val root = directory.toFile().canonicalFile
        val original = File(root, "res/values/strings.xml").apply { parentFile.mkdirs(); writeText("<resources/>") }
        val alias = File(root, "res/values-fr/strings.xml").apply { parentFile.mkdirs() }
        Files.createSymbolicLink(alias.toPath(), original.toPath())
        val watcher = PollingSourceWatcher(
            System::nanoTime, System::currentTimeMillis, listOf(original.parentFile, alias.parentFile), kotlinx.coroutines.Dispatchers.IO, extension = "xml",
        ).apply { statSliceTicks = 1 }
        watcher.watch(only = { it.files.isNotEmpty() }) {
            overwrite(original)
            val change = awaitItem()
            assertEquals(setOf(original.path, alias.path), change.files.map { it.path }.toSet())
            assertEquals(setOf(original.observedSource().canonicalPath), change.files.map { it.canonicalPath }.toSet())
        }
    }

    @Test fun `감시 루트 밖의 보여 주는 파일은 그림이 그 내용이면 열기만으로 알리지 않고 고치면 알린다`() {
        val (watcher, outside) = outsideRoot()
        val opened = outside.lastModified()
        watcher.watch({ listOf(outside) }, { _, mtime -> mtime == opened }, only = { it.files.isNotEmpty() }) {
            awaitTicks(watcher, 5)
            expectNoEvents()
            overwrite(outside)
            assertEquals(listOf(outside.observedSource()), awaitItem().files)
        }
    }

    @Test fun `감시 루트 밖의 보여 주는 파일이 그림과 다른 내용이면 처음 볼 때 알린다`() {
        val (watcher, outside) = outsideRoot()
        watcher.watch({ listOf(outside) }, { _, _ -> false }, only = { it.files.isNotEmpty() }) {
            assertEquals(listOf(outside.observedSource()), awaitItem().files)
        }
    }

    @Test fun `감시 루트 밖의 보여 주는 파일이 지워졌다 다시 생기면 알린다`() {
        val (watcher, outside) = outsideRoot()
        watcher.rewalkMs = 0
        val opened = outside.lastModified()
        val shownFiles = java.util.concurrent.atomic.AtomicReference(emptyList<File>())
        watcher.watch({ shownFiles.get() }, { _, mtime -> mtime == opened }, only = { it.files.isNotEmpty() }) {
            awaitTicks(watcher, 3)
            shownFiles.set(listOf(outside))
            awaitTicks(watcher, 3)
            assertTrue(outside.delete())
            awaitTicks(watcher, 10)
            outside.writeText("package a\nval again = 1\n")
            outside.setLastModified(opened + 5_000)
            assertEquals(listOf(outside.observedSource()), awaitItem().files)
        }
    }

    private fun outsideRoot(): Pair<PollingSourceWatcher, File> {
        val base = directory.toFile().canonicalFile
        val root = File(base, "watched").apply { mkdirs() }
        val outside = File(base, "outside/Shown.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        return PollingSourceWatcher(System::nanoTime, System::currentTimeMillis, listOf(root), kotlinx.coroutines.Dispatchers.IO).apply { periodMs = 100; statSliceTicks = 1 } to outside
    }

    private suspend fun awaitTicks(w: PollingSourceWatcher, more: Long) {
        val from = w.stats["ticks"] as Long
        kotlinx.coroutines.withTimeout(5_000) {
            w.samples.first { (it["ticks"] as Long) >= from + more }
        }
    }

    @Test fun `안 보여 주는 파일의 제자리 덮어쓰기는 전체 stat 조각이 잡는다`() {
        val root = directory.toFile().canonicalFile
        val quiet = File(root, "a/Quiet.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        val dirMtime = quiet.parentFile.lastModified()
        PollingSourceWatcher(System::nanoTime, System::currentTimeMillis, listOf(root), kotlinx.coroutines.Dispatchers.IO).apply { statSliceTicks = 1 }.watch(only = { it.files.isNotEmpty() }) {
            overwrite(quiet)
            quiet.parentFile.setLastModified(dirMtime)
            assertEquals(listOf(quiet.observedSource()), awaitItem().files)
        }
    }

    @Test fun `임시 파일을 옮겨 쓴 저장은 디렉터리 mtime 으로 잡는다`() {
        val root = directory.toFile().canonicalFile
        val target = File(root, "a/Saved.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        PollingSourceWatcher(System::nanoTime, System::currentTimeMillis, listOf(root), kotlinx.coroutines.Dispatchers.IO).apply { statSliceTicks = 1_000 }.watch(only = { it.files.isNotEmpty() }) {
            val tmp = File(root, "a/Saved.kt.tmp").apply { writeText("package a\n// saved\n"); setLastModified(target.lastModified() + 2_000) }
            Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
            val c = awaitItem()
            assertEquals(listOf(target.observedSource()), c.files)
            assertEquals(emptyList<ObservedFile>(), c.created)
        }
    }

    @Test fun `디렉터리째 지운 파일을 지운 것으로 알린다`() {
        val root = directory.toFile().canonicalFile
        val deep = File(root, "b/c/Deep.kt").apply { parentFile.mkdirs(); writeText("package c\n") }
        PollingSourceWatcher(System::nanoTime, System::currentTimeMillis, listOf(root), kotlinx.coroutines.Dispatchers.IO).watch(only = { it.deleted.isNotEmpty() }) {
            File(root, "b").deleteRecursively()
            assertEquals(listOf(deep.observedSource()), awaitItem().deleted)
        }
    }

    @Test fun `디렉터리 mtime 이 그대로여도 전체 walk 가 생성 · 삭제를 줍는다`() {
        val root = directory.toFile().canonicalFile
        val dir = File(root, "a").apply { mkdirs() }
        val gone = File(dir, "Gone.kt").apply { writeText("package a\n") }
        PollingSourceWatcher(System::nanoTime, System::currentTimeMillis, listOf(root), kotlinx.coroutines.Dispatchers.IO).apply { rewalkMs = 400; statSliceTicks = 1_000 }.watch(only = { true }) {
            val dirMtime = dir.lastModified()
            gone.delete()
            val born = File(dir, "Born.kt").apply { writeText("package a\n") }
            dir.setLastModified(dirMtime)
            val seen = ArrayList<FileBatch>()
            while (seen.none { gone.observedSource() in it.deleted } || seen.none { born.observedSource() in it.created }) {
                seen += runCatching { awaitItem() }.getOrElse { throw AssertionError("지운 파일 · 새 파일을 다 줍지 못했다: $seen", it) }
            }
            assertTrue(seen.all { it.files.isEmpty() }, "$seen")
        }
    }

    @Test fun `벽시계가 바뀌어도 전체 walk 는 단조 시간이 찬 뒤 돈다`() = runTest {
        val root = directory.toFile().canonicalFile
        val dir = File(root, "a").apply { mkdirs() }
        var wallMs = 10_000L
        val watcher = PollingSourceWatcher(
            { testScheduler.currentTime * 1_000_000 }, { wallMs }, listOf(root), StandardTestDispatcher(testScheduler),
        ).apply { rewalkMs = 300; periodMs = 100; dirEveryTicks = 100 }
        val changes = mutableListOf<FileBatch>()
        backgroundScope.launch { watcher.changes({ emptyList() }, { _, _ -> false }).collect { changes += it } }
        advanceTimeBy(100)
        runCurrent()

        val dirMtime = dir.lastModified()
        val born = File(dir, "Born.kt").apply { writeText("package a\n") }
        assertTrue(dir.setLastModified(dirMtime))
        wallMs += 10_000
        advanceTimeBy(100)
        runCurrent()
        assertTrue(changes.isEmpty())

        wallMs -= 15_000
        advanceTimeBy(100)
        runCurrent()
        val change = changes.single()
        assertEquals(listOf(born.observedSource()), change.created)
        assertEquals(born.lastModified(), change.mtimeMs)
        assertEquals(wallMs, change.firedMs)
        assertEquals(300_000_000L, change.firedNs)
    }

    @Test fun `status 가 읽는 감시 비용을 낸다`() {
        val root = directory.toFile().canonicalFile
        File(root, "a/One.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        val w = PollingSourceWatcher(System::nanoTime, System::currentTimeMillis, listOf(root), kotlinx.coroutines.Dispatchers.IO)
        w.watch(only = { false }) {
            val s = w.stats
            assertEquals(setOf("files", "dirs", "hotSet", "ticks", "hotPeriodMs", "periodMs", "cpuPct", "usPerTick"), s.keys)
            assertEquals(1, s["files"])
            assertEquals(2, s["dirs"])
            assertEquals(setOf("hot", "dir", "slice", "walk"), (s["usPerTick"] as Map<*, *>).keys)
            assertTrue((s["cpuPct"] as String).matches(Regex("""\d+\.\d\d""")))
        }
    }

    private fun overwrite(f: File) {
        val before = f.lastModified()
        f.writeText(f.readText() + "// edit\n")
        f.setLastModified(before + 2_000)
    }
}
