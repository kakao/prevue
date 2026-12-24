package prevue.application.service

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import prevue.application.domain.model.WorkspaceEvent
import prevue.application.domain.rule.AwaitPolicy
import prevue.application.domain.model.BuildNotice
import prevue.application.domain.model.ExternalResult
import prevue.application.domain.model.ReloadResult
import prevue.application.domain.model.SourceChange
import prevue.application.domain.model.SourceId
import prevue.application.port.SourceFileRepository

@SingleIn(AppScope::class)
class Watchers @Inject internal constructor(
    private val ws: Workspace,
    private val hotReload: HotReload,
    private val tabs: Tabs,
    private val externalBuilds: ExternalBuilds,
    private val sourceFiles: SourceFileRepository,
    private val callers: StaleCallers,
    private val catalog: PreviewCatalog,
) {
    suspend fun applySources(change: SourceChange): ReloadResult? {
        guarded("새 파일을 적지 못했다") {
            note(change.created.map { it.id }, removedSources(change))
            if (sourceFiles.update(change.created, change.deleted)) ws.emit(WorkspaceEvent.ProjectFilesChanged)
        }
        return try {
            when {
                change.files.isNotEmpty() -> hotReload.applyWatchedSources(change)
                change.created.isNotEmpty() -> hotReload.applyCreated(change)
                else -> null
            }
        } finally {
            currentCoroutineContext().ensureActive()
            guarded("preview-files") { indexPreviewFiles(change) }
            if (change.created.isNotEmpty() || change.deleted.isNotEmpty()) guarded("tab-files") {
                tabs.trackFiles(change.created.map { it.id }, change.deleted.map { it.id })
            }
        }
    }

    private suspend fun guarded(tag: String, block: suspend () -> Unit) {
        try { block() } catch (e: CancellationException) { throw e } catch (e: Exception) {
            System.err.println("[prevue] $tag: $e")
        }
    }

    suspend fun applyResources(change: SourceChange): ReloadResult = hotReload.applyWatchedResources(change)

    suspend fun applyBuild(notice: BuildNotice): ExternalResult = externalBuilds.applyBuild(notice.change, notice.done)

    fun noteBehindBuildIn(scope: CoroutineScope): Job = scope.launch { noteBehindBuild() }.also(ws::seededBy)

    suspend fun noteBehindBuild() {
        try {
            val behind = callers.behindBuild()
            if (behind.size > MAX_BEHIND_BUILD) {
                System.err.println("[prevue] 빌드 뒤에 바뀐 소스가 ${behind.size}개라 함께 싣지 않는다 — 부르는 쪽이 저장될 때 실린다")
                return
            }
            note(behind, emptyList())
            if (behind.isNotEmpty()) System.err.println("[prevue] 빌드 뒤에 바뀐 소스 ${behind.size}개를 다음 컴파일에 함께 싣는다")
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            System.err.println("[prevue] 빌드 뒤에 바뀐 소스를 찾지 못했다: $e")
        }
    }

    fun shownSources(): List<SourceId> {
        val state = ws.now
        return listOfNotNull(state.board?.file?.id ?: state.current?.file)
    }

    fun shows(file: SourceId, mtime: Long): Boolean =
        ws.now.let { AwaitPolicy.shows(mtime, it.compiledMtime[file]?.first, it.openedAtMs) }

    private fun removedSources(change: SourceChange): List<SourceId> =
        change.deleted.map { it.id }.distinct().filter { sourceFiles.modifiedAt(it) == null }

    private fun note(created: List<SourceId>, deleted: List<SourceId>) = ws.noteCreated(created, deleted)

    suspend fun indexPreviewFiles(change: SourceChange? = null) {
        if (change == null) catalog.build() else catalog.update(
            (change.files + change.created).map { it.id }.distinct(),
            removedSources(change),
        )
    }

    private companion object {
        const val MAX_BEHIND_BUILD = 64
    }
}
