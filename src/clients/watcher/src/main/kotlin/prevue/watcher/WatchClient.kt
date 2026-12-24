package prevue.watcher

import java.io.File
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

// 삭제 뒤에는 심링크의 대상을 복원할 수 없어 관찰할 때의 두 경로를 함께 보낸다.
data class ObservedFile(val canonicalPath: String, val path: String)

class FileBatch(
    val files: List<ObservedFile>, val mtimeMs: Long, val firedMs: Long, val firedNs: Long,
    val created: List<ObservedFile> = emptyList(),
    val deleted: List<ObservedFile> = emptyList(),
)

class BuildBatch(
    val own: List<String>, val deps: List<String>, val resources: List<String>, val buildFiles: List<String>,
    val outputsExist: Boolean, val done: Boolean,
)

interface WatchQueries {
    fun priorityFiles(): List<String>
    fun alreadyShown(path: String, mtime: Long): Boolean
}

interface WatchReceiver {
    suspend fun sources(batch: FileBatch)
    suspend fun resources(batch: FileBatch)
    suspend fun build(batch: BuildBatch)
}

interface WatchClient {
    val sourceStats: Map<String, Any?>
    val buildStats: Map<String, Any?>
    val valueStats: Map<String, Any?>

    fun start(scope: CoroutineScope, seeded: Job, queries: WatchQueries, receiver: WatchReceiver)
}

class BuildTargets(
    val own: List<File> = emptyList(), val deps: List<File> = emptyList(),
    val resources: List<File> = emptyList(), val buildFiles: List<File> = emptyList(),
) {
    internal fun groups() = listOf("own" to own, "deps" to deps, "resources" to resources, "build-files" to buildFiles)
}

class FileWatcher(
    roots: List<File>, valueDirs: List<File>, targets: BuildTargets,
    io: CoroutineDispatcher, nowNs: () -> Long, nowMs: () -> Long,
) : WatchClient {
    private val sources = PollingSourceWatcher(nowNs, nowMs, roots, io)
    private val values = PollingSourceWatcher(nowNs, nowMs, valueDirs, io, extension = "xml").apply { statSliceTicks = 1 }
    private val builds = PollingBuildWatcher(nowMs, targets.groups(), io)

    override val sourceStats get() = sources.stats
    override val buildStats get() = builds.stats
    override val valueStats get() = values.stats

    override fun start(scope: CoroutineScope, seeded: Job, queries: WatchQueries, receiver: WatchReceiver) {
        scope.launch {
            seeded.join()
            sources.changes(queries::priorityFiles, queries::alreadyShown).collect(receiver::sources)
        }
        scope.launch { builds.changes().collect(receiver::build) }
        scope.launch { values.changes({ emptyList() }, { _, _ -> false }).collect(receiver::resources) }
    }
}
