package prevue.server

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.ContributesTo
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.SingleIn
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import prevue.application.domain.model.BuildChange
import prevue.application.domain.model.BuildNotice
import prevue.application.domain.model.BuildOutput
import prevue.application.domain.model.ObservedSource
import prevue.application.domain.model.SourceChange
import prevue.application.domain.model.SourceId
import prevue.application.domain.model.WatchStats
import prevue.application.port.WatchMeter
import prevue.application.service.Watchers
import prevue.infrastructure.bindings.WatchInput
import prevue.watcher.BuildBatch
import prevue.watcher.FileBatch
import prevue.watcher.ObservedFile
import prevue.watcher.WatchClient
import prevue.watcher.WatchQueries
import prevue.watcher.WatchReceiver

@ContributesTo(AppScope::class)
@BindingContainer
internal object WatchBindings {
    @Provides fun input(runner: HotSwapRunner): WatchInput = runner

    @Provides fun meter(client: WatchClient?): WatchMeter = WatchMeter {
        client?.let { WatchStats(it.sourceStats, it.buildStats, it.valueStats) }
    }
}

@SingleIn(AppScope::class)
@Inject
internal class HotSwapRunner(
    private val watchers: Watchers,
    private val client: WatchClient?,
) : WatchInput, WatchQueries, WatchReceiver {
    private val started = MutableStateFlow(false)
    private val _logs = MutableSharedFlow<String>(extraBufferCapacity = 64)
    override val logs: SharedFlow<String> = _logs

    override fun start(scope: CoroutineScope) {
        if (client == null || !started.compareAndSet(false, true)) return
        client.start(scope, watchers.noteBehindBuildIn(scope), this, this)
    }

    override fun priorityFiles() = watchers.shownSources().map { it.location }
    override fun alreadyShown(path: String, mtime: Long) = watchers.shows(SourceId(path), mtime)

    override suspend fun sources(batch: FileBatch) {
        val change = batch.change()
        watchers.applySources(change, _logs::emit) { result ->
            val files = change.files.distinctBy { it.id }.ifEmpty { change.created }
            HotSwapLog.line(change, result, files)?.let { _logs.emit(it) }
        }
    }

    override suspend fun resources(batch: FileBatch) = guarded("values-watch") {
        val change = batch.change()
        val files = change.files + change.created + change.deleted
        if (files.isEmpty()) null else HotSwapLog.line(change, watchers.applyResources(change), files)
    }

    override suspend fun build(batch: BuildBatch) = guarded("stale-watch") {
        val change = BuildChange(batch.own.map(::BuildOutput), batch.deps.map(::BuildOutput), batch.resources, batch.buildFiles, batch.outputsExist)
        val notice = BuildNotice(change, batch.done)
        HotSwapLog.line(notice, watchers.applyBuild(notice))
    }

    private suspend fun guarded(tag: String, block: suspend () -> String?) {
        val text = try { block() } catch (e: CancellationException) { throw e } catch (e: Exception) { "$tag: $e" }
        text?.let { _logs.emit(it) }
    }
}

private fun ObservedFile.source() = ObservedSource(SourceId(canonicalPath), path, File(path).name)

private fun FileBatch.change() = SourceChange(
    files.map(ObservedFile::source), mtimeMs, firedMs, firedNs, created.map(ObservedFile::source), deleted.map(ObservedFile::source),
)
