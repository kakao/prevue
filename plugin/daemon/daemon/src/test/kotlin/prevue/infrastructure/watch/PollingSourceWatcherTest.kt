package prevue.infrastructure.watch

import prevue.infrastructure.bindings.SystemClocks
import app.cash.turbine.ReceiveTurbine
import app.cash.turbine.test
import java.io.File
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import kotlinx.coroutines.flow.filter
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
import prevue.application.port.SourceChange
import prevue.daemon.fake.awaitUntil
import prevue.daemon.fake.dispatchersOn
import prevue.daemon.fake.realDispatchers

/** D-56. 생성 · 삭제는 저장(files)이 아니라 따로 알린다 — 저장 → 화면은 그대로 수정된 파일만 받는다. */
class PollingSourceWatcherTest {
    @TempDir lateinit var directory: Path

    /** 등록을 마치고 첫 틱이 돌았다 — 그 뒤의 바뀜만 알린다. */
    private fun PollingSourceWatcher.awaitFirstTick() = awaitUntil("감시의 첫 틱") { stats.isNotEmpty() }

    private fun PollingSourceWatcher.watch(
        hot: () -> List<File> = { emptyList() }, shown: (File, Long) -> Boolean = { _, _ -> false },
        only: (SourceChange) -> Boolean, validate: suspend ReceiveTurbine<SourceChange>.() -> Unit,
    ) =
        runBlocking {
            changes(hot, shown).filter(only).test(timeout = 5.seconds) {
                awaitFirstTick()
                validate()
                cancelAndIgnoreRemainingEvents()
            }
        }

    @Test fun `새 파일과 지운 파일을 저장과 갈라 알린다`() {
        val root = directory.toFile().canonicalFile
        val old = File(root, "a/Old.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        PollingSourceWatcher(SystemClocks.monotonic, SystemClocks.wall, listOf(root), realDispatchers).watch(only = { it.created.isNotEmpty() || it.deleted.isNotEmpty() }) {
            val fresh = File(root, "a/New.kt").apply { writeText("package a\n") }   // 첫 틱 뒤다 — 처음 등록은 생성이 아니다
            val c1 = awaitItem()
            assertEquals(listOf(fresh), c1.created)
            assertEquals(emptyList<File>(), c1.files)

            val nested = File(root, "b/c/Deep.kt").apply { parentFile.mkdirs(); writeText("package c\n") }
            assertEquals(listOf(nested), awaitItem().created)

            old.delete()
            val c3 = awaitItem()
            assertEquals(listOf(old), c3.deleted)
            assertEquals(emptyList<File>(), c3.files)
        }
    }

    @Test fun `보여 주는 파일의 제자리 덮어쓰기를 저장으로 알린다`() {
        val root = directory.toFile().canonicalFile
        val shown = File(root, "a/Shown.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        PollingSourceWatcher(SystemClocks.monotonic, SystemClocks.wall, listOf(root), realDispatchers).apply { periodMs = 60_000 }.watch({ listOf(shown) }, only = { it.files.isNotEmpty() }) {
            overwrite(shown)
            val c = awaitItem()
            assertEquals(listOf(shown), c.files)
            assertEquals(emptyList<File>(), c.created)
        }
    }

    @Test fun `감시 루트 밖의 보여 주는 파일은 그림이 그 내용이면 열기만으로 알리지 않고 고치면 알린다`() {
        val (watcher, outside) = outsideRoot()
        val opened = outside.lastModified()
        watcher.watch({ listOf(outside) }, { _, mtime -> mtime == opened }, only = { it.files.isNotEmpty() }) {
            awaitTicks(watcher, 5)
            expectNoEvents()
            overwrite(outside)
            assertEquals(listOf(outside), awaitItem().files)
        }
    }

    @Test fun `감시 루트 밖의 보여 주는 파일이 그림과 다른 내용이면 처음 볼 때 알린다`() {
        val (watcher, outside) = outsideRoot()
        watcher.watch({ listOf(outside) }, { _, _ -> false }, only = { it.files.isNotEmpty() }) {
            assertEquals(listOf(outside), awaitItem().files)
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
            assertEquals(listOf(outside), awaitItem().files)
        }
    }

    private fun outsideRoot(): Pair<PollingSourceWatcher, File> {
        val base = directory.toFile().canonicalFile
        val root = File(base, "watched").apply { mkdirs() }
        val outside = File(base, "outside/Shown.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        return PollingSourceWatcher(SystemClocks.monotonic, SystemClocks.wall, listOf(root), realDispatchers).apply { periodMs = 100; statSliceTicks = 1 } to outside
    }

    private fun awaitTicks(w: PollingSourceWatcher, more: Long) {
        val from = w.stats["ticks"] as Long
        awaitUntil("핫셋이 $more 번 더 돌기") { (w.stats["ticks"] as Long) >= from + more }
    }

    @Test fun `안 보여 주는 파일의 제자리 덮어쓰기는 전체 stat 조각이 잡는다`() {
        val root = directory.toFile().canonicalFile
        val quiet = File(root, "a/Quiet.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        val dirMtime = quiet.parentFile.lastModified()
        PollingSourceWatcher(SystemClocks.monotonic, SystemClocks.wall, listOf(root), realDispatchers).apply { statSliceTicks = 1 }.watch(only = { it.files.isNotEmpty() }) {
            overwrite(quiet)
            quiet.parentFile.setLastModified(dirMtime)
            assertEquals(listOf(quiet), awaitItem().files)
        }
    }

    @Test fun `임시 파일을 옮겨 쓴 저장은 디렉터리 mtime 으로 잡는다`() {
        val root = directory.toFile().canonicalFile
        val target = File(root, "a/Saved.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        PollingSourceWatcher(SystemClocks.monotonic, SystemClocks.wall, listOf(root), realDispatchers).apply { statSliceTicks = 1_000 }.watch(only = { it.files.isNotEmpty() }) {
            val tmp = File(root, "a/Saved.kt.tmp").apply { writeText("package a\n// saved\n"); setLastModified(target.lastModified() + 2_000) }
            Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
            val c = awaitItem()
            assertEquals(listOf(target), c.files)
            assertEquals(emptyList<File>(), c.created)
        }
    }

    @Test fun `디렉터리째 지운 파일을 지운 것으로 알린다`() {
        val root = directory.toFile().canonicalFile
        val deep = File(root, "b/c/Deep.kt").apply { parentFile.mkdirs(); writeText("package c\n") }
        PollingSourceWatcher(SystemClocks.monotonic, SystemClocks.wall, listOf(root), realDispatchers).watch(only = { it.deleted.isNotEmpty() }) {
            File(root, "b").deleteRecursively()
            assertEquals(listOf(deep), awaitItem().deleted)
        }
    }

    @Test fun `디렉터리 mtime 이 그대로여도 전체 walk 가 생성 · 삭제를 줍는다`() {
        val root = directory.toFile().canonicalFile
        val dir = File(root, "a").apply { mkdirs() }
        val gone = File(dir, "Gone.kt").apply { writeText("package a\n") }
        PollingSourceWatcher(SystemClocks.monotonic, SystemClocks.wall, listOf(root), realDispatchers).apply { rewalkMs = 400; statSliceTicks = 1_000 }.watch(only = { true }) {
            val dirMtime = dir.lastModified()
            gone.delete()
            val born = File(dir, "Born.kt").apply { writeText("package a\n") }
            dir.setLastModified(dirMtime)
            val seen = ArrayList<SourceChange>()
            while (seen.none { gone in it.deleted } || seen.none { born in it.created }) {      // 한 틱에 올지 둘에 나뉠지 정해 두지 않는다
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
            { testScheduler.currentTime * 1_000_000 }, { wallMs }, listOf(root), dispatchersOn(StandardTestDispatcher(testScheduler)),
        ).apply { rewalkMs = 300; periodMs = 100; dirEveryTicks = 100 }
        val changes = mutableListOf<SourceChange>()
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
        assertEquals(listOf(born), change.created)
        assertEquals(born.lastModified(), change.mtimeMs)
        assertEquals(wallMs, change.firedMs)
        assertEquals(300_000_000L, change.firedNs)
    }

    @Test fun `status 가 읽는 감시 비용을 낸다`() {
        val root = directory.toFile().canonicalFile
        File(root, "a/One.kt").apply { parentFile.mkdirs(); writeText("package a\n") }
        val w = PollingSourceWatcher(SystemClocks.monotonic, SystemClocks.wall, listOf(root), realDispatchers)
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
