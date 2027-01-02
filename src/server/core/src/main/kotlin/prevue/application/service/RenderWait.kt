package prevue.application.service

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.flow.dropWhile
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withTimeoutOrNull
import prevue.application.port.SourceFileRepository
import prevue.domain.model.Blocker
import prevue.domain.model.RenderAssessment
import prevue.domain.model.RenderGoal
import prevue.domain.model.ShowResult
import prevue.domain.model.SourceId
import prevue.domain.model.WaitResult
import prevue.domain.model.WatchedId
import prevue.domain.model.WorkspaceState
import prevue.domain.model.requireUnblocked
import prevue.domain.policy.AwaitPolicy
import prevue.domain.policy.AwaitPolicy.Decision
import prevue.domain.policy.AwaitPolicy.Observation
import prevue.domain.policy.RenderPolicy

@SingleIn(AppScope::class)
class RenderWait @Inject internal constructor(
    private val ws: Workspace,
    private val sourceFiles: SourceFileRepository,
) {
    class Assessment private constructor(val render: RenderAssessment, completed: Boolean) {
        constructor(shown: ShowResult) : this(RenderPolicy.single(shown), true)
        constructor(result: WaitResult) : this(RenderPolicy.waited(result), when (result) {
            is WaitResult.BoardDone -> result.complete
            is WaitResult.Single -> true
            is WaitResult.CompileFailed, is WaitResult.TimedOut -> false
        })

        val ok: Boolean = RenderPolicy.achieved(RenderGoal.LATEST_IMAGE, completed, render.overall)
    }

    suspend fun awaitRender(files: List<String>, timeoutMs: Long): WaitResult {
        val requestedAtMs = ws.nowMs()
        val startedNs = ws.monotonic.nowNs()
        val targets = targets(files)
        val policy = AwaitPolicy(targets.sources, timeoutMs)
        val remaining = timeoutMs - ws.monotonic.elapsedMs(startedNs)
        withTimeoutOrNull(remaining) {
            ws.state.first { policy.compiled(it, targets.mtimes, requestedAtMs) }
        } ?: return policy.compileTimeout(ws.now, ws.monotonic.elapsedMs(startedNs))
        return settled(policy, startedNs)
    }

    sealed interface BoardWait {
        data object Immediate : BoardWait
        data class Waited(val result: WaitResult) : BoardWait
    }

    suspend fun awaitBoard(timeoutMs: Long): BoardWait {
        val state = ws.now
        val board = state.board?.takeUnless { state.interactive } ?: return BoardWait.Immediate
        val policy = AwaitPolicy(setOf(board.file.id), timeoutMs)
        return BoardWait.Waited(settled(policy, ws.monotonic.nowNs()))
    }

    private suspend fun settled(policy: AwaitPolicy, startedNs: Long): WaitResult {
        fun waited() = ws.monotonic.elapsedMs(startedNs)
        fun modified(state: WorkspaceState) = policy.failureSources(state).associateWith(sourceFiles::modifiedAt)

        val initial = ws.now
        val decision = policy.decide(initial, modified(initial), waited(), Observation.START)
        if (decision is Decision.Answer) return decision.result
        return withTimeoutOrNull(policy.timeoutMs - waited()) {
            ws.state.dropWhile { it === initial }
                .map { policy.decide(it, modified(it), waited(), Observation.CHANGE) }
                .filterIsInstance<Decision.Answer>().first().result
        } ?: ws.now.let { policy.boardTimeout(it, modified(it), waited()) }
    }

    private data class Targets(val sources: Set<SourceId>, val mtimes: Map<WatchedId, Long>)

    private fun targets(files: List<String>): Targets {
        val ids = files.flatMap { path ->
            val resources = sourceFiles.resources(path)
            if (resources.isEmpty()) listOf(sourceFiles.identify(path) to null) else resources.map { SourceId(it.id.location) to it.id }
        }.ifEmpty {
            val state = ws.now
            listOfNotNull(state.board?.file?.id ?: state.current?.file ?: state.activeTabOrNull()?.file?.id).map { it to null }
        }
        requireUnblocked(ids.isNotEmpty()) { Blocker.NothingToWait }
        val sources = ids.map { (id, _) -> sourceFiles.source(id) }
        val mtimes = ids.associate { (id, resource) ->
            val key: WatchedId = resource ?: id
            key to requireNotNull(sourceFiles.modifiedAt(id)) { "파일이 없다: ${id.location}" }
        }
        requireUnblocked(ws.watchRoots.isNotEmpty()) { Blocker.WatchOff }
        val outside = sources.filterNot { it.watched }
        requireUnblocked(outside.isEmpty()) { Blocker.OutsideWatch(outside.map { it.name }) }
        return Targets(sources.mapTo(mutableSetOf()) { it.id }, mtimes)
    }
}
