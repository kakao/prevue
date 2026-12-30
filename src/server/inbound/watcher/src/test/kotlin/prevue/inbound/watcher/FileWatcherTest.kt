package prevue.inbound.watcher

import java.io.File
import kotlin.coroutines.ContinuationInterceptor
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

@OptIn(ExperimentalCoroutinesApi::class)
class FileWatcherTest {
    @TempDir lateinit var root: File

    @Test fun `기동 확인은 소스만 기다리고 중계 종료 뒤에는 세 감시가 모두 멈춘다`() = runTest {
        val source = File(root, "Card.kt").apply { writeText("package card") }
        val values = File(root, "values.xml").apply { writeText("<resources/>") }
        val output = File(root, "classes.jar").apply { writeText("old") }
        val dispatcher = StandardTestDispatcher(testScheduler)
        val delivery = StandardTestDispatcher(testScheduler)
        val watcher = FileWatcher(listOf(root), listOf(root), BuildTargets(own = listOf(output)), dispatcher,
            { testScheduler.currentTime * 1_000_000 }, { testScheduler.currentTime }, { java.time.Instant.ofEpochMilli(testScheduler.currentTime) })
        val relay = Job()
        val seed = Job()
        val events = mutableListOf<String>()
        val queries = object : WatchQueries {
            override fun priorityFiles() = listOf(source.path)
            override fun alreadyShown(path: String, mtime: Long) = false
        }
        suspend fun receive(event: String) {
            assertEquals(delivery, currentCoroutineContext()[ContinuationInterceptor])
            events += event
        }
        val receiver = object : WatchReceiver {
            override suspend fun sources(batch: FileBatch) = receive(batch.files.single().path)
            override suspend fun resources(batch: FileBatch) = receive(batch.files.single().path)
            override suspend fun build(batch: BuildBatch) = receive("build ${batch.done}")
        }
        try {
            watcher.start(CoroutineScope(relay + delivery), seed, queries, receiver)
            runCurrent()
            assertTrue(values.setLastModified(values.lastModified() + 2_000))
            assertTrue(output.setLastModified(output.lastModified() + 2_000))
            advanceTimeBy(4_000)
            assertTrue(watcher.sourceStats.isEmpty())
            assertEquals(listOf(values.path, "build false", "build true"), events)
            seed.complete()
            runCurrent()
            repeat(3) { assertTrue(source.setLastModified(source.lastModified() + 2_000)) }
            advanceTimeBy(500)
            assertEquals(listOf(values.path, "build false", "build true", source.path), events)
        } finally {
            seed.cancel()
            relay.cancelAndJoin()
        }
        val ticks = watcher.sourceStats["ticks"]
        advanceTimeBy(4_000)
        assertEquals(ticks, watcher.sourceStats["ticks"])
    }
}
