package prevue.application.service

import prevue.domain.model.SourceId
import prevue.domain.model.Verbatim
import prevue.domain.policy.FreshnessPolicy
import java.time.Instant
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.yield
import prevue.domain.model.Board
import prevue.domain.model.BoardEpoch
import prevue.domain.model.BoardFill
import prevue.domain.model.CardResult
import prevue.domain.model.CardWrite
import prevue.domain.model.ModuleGraph
import prevue.domain.model.ModuleInfo
import prevue.domain.model.ScreenSize
import prevue.domain.model.Shot
import prevue.domain.model.StaleReason
import prevue.domain.model.WorkspaceEvent
import prevue.domain.model.WorkspaceState
import prevue.domain.model.WatchRoot
import prevue.domain.model.WatchedId
import prevue.domain.policy.StaleReasons
import prevue.common.Clock
import prevue.common.MonotonicClock
import prevue.application.port.WorkspaceStore

class Workspace(
    val module: ModuleInfo,
    private val clock: Clock,
    val graph: ModuleGraph,
    val watchRoots: List<WatchRoot>,
    private val store: WorkspaceStore,
    internal val monotonic: MonotonicClock,
) {
    init { store.edit { it.copy(lastRenderMs = clock.nowMs(), lastRenderNs = monotonic.nowNs()) } }

    val state: StateFlow<WorkspaceState> get() = store.state
    val now: WorkspaceState get() = store.state.value
    val events: SharedFlow<WorkspaceEvent> get() = store.events

    fun nowMs(): Long = clock.nowMs()

    internal fun nowInstant(): Instant = clock.nowInstant()

    fun recordCard(epoch: BoardEpoch, index: Int, write: CardWrite, result: CardResult.Completed?) {
        store.edit { it.withCard(epoch, index, write, result) }
    }

    fun recordFill(fill: BoardFill) {
        store.edit { it.withFill(fill) }
    }

    fun recordPosture(round: Long, size: ScreenSize, shot: Shot) {
        store.edit { it.withPosture(round, size, shot) }
    }

    fun recordMiss(round: Long, size: ScreenSize) {
        store.edit { it.withMiss(round, size) }
    }

    fun noteCreated(created: List<SourceId>, deleted: List<SourceId>, seeded: Boolean = false) {
        if (created.isEmpty() && deleted.isEmpty()) return
        store.edit { it.withCreated(created, deleted.toSet(), seeded) }
    }

    fun noteStale(reason: String, detail: StaleReason) {
        store.edit { it.copy(stale = it.stale + (reason to detail)) }
    }

    private val seeding = MutableStateFlow<List<Job>>(emptyList())

    fun seededBy(job: Job) { seeding.update { it + job } }

    suspend fun seedsNoted() { seeding.value.joinAll() }

    private val turn = Mutex()
    private val savesWaiting = MutableStateFlow(0)

    suspend fun <T> exclusive(block: suspend (WorkspaceEditor) -> T): T = turn.withLock { edited(block) }

    suspend fun exclusiveIfFree(block: suspend (WorkspaceEditor) -> Unit): Boolean {
        if (!turn.tryLock()) return false
        try { edited(block) } finally { turn.unlock() }
        return true
    }

    private suspend fun <T> edited(block: suspend (WorkspaceEditor) -> T): T {
        yield()
        var open = true
        val ed = WorkspaceEditor(clock) { edit -> check(open) { "줄 밖에서 쓴다" }; store.edit(edit) }
        try { return block(ed) } finally {
            open = false
            if (store.state.value.work != null) store.edit { it.copy(work = null) }
        }
    }

    suspend fun <T> saving(block: suspend (WorkspaceEditor) -> T): T {
        savesWaiting.update { it + 1 }
        try { return exclusive(block) } finally { savesWaiting.update { it - 1 } }
    }

    val reloadPending: Boolean get() = savesWaiting.value > 0

    fun emit(ev: WorkspaceEvent) { store.emit(ev) }
}

class WorkspaceEditor internal constructor(
    private val clock: Clock,
    private val write: ((WorkspaceState) -> WorkspaceState) -> WorkspaceState,
) {
    fun update(edit: (WorkspaceState) -> WorkspaceState): WorkspaceState = write(edit)

    fun openBoard(board: Board?) { update { it.copy(board = board) } }

    fun updateBoard(epoch: BoardEpoch? = null, edit: (Board) -> Board): Board? =
        update { state -> state.board?.takeIf { epoch == null || it.epoch == epoch }?.let { state.copy(board = edit(it)) } ?: state }.board

    fun markCompiled(seen: Map<WatchedId, Long>) {
        val now = clock.nowMs()
        update { it.copy(compiledMtime = it.compiledMtime + seen.mapValues { (_, mtime) -> mtime to now }) }
    }

    fun forgetNew(files: List<SourceId>) {
        if (files.isEmpty()) return
        val done = files.toSet()
        update { it.copy(newFiles = it.newFiles - done) }
    }

    fun markFailed(files: Collection<SourceId>, reason: StaleReason) {
        update { state ->
            val failure = reason.copy(missesSave = files.any(state.seedFiles::contains))
            state.copy(failedSources = state.failedSources + files, stale = state.stale + (StaleReasons.COMPILE to failure))
        }
    }

    fun resolveSources(files: Collection<SourceId>) {
        if (files.isEmpty()) return
        val done = files.toSet()
        update {
            val state = it.copy(newFiles = it.newFiles - done, seedFiles = it.seedFiles - done)
            if (state.failedSources.none { file -> file in done }) return@update state
            val next = state.withoutFailed(done)
            if (next.failedSources.isEmpty()) return@update next.copy(stale = next.stale - StaleReasons.COMPILE)
            val reason = next.stale[StaleReasons.COMPILE] ?: return@update next
            val paths = next.failedSources.map { file -> file.location }
            if (reason.files.all { path -> path in paths }) return@update next
            val messages = next.lastCompileFailure?.compile?.messages.orEmpty()
            val error = FreshnessPolicy.firstError(paths, messages)?.let(::Verbatim)
            val remaining = reason.copy(files = paths, message = error, missesSave = next.failedSources.any(next.seedFiles::contains))
            next.copy(stale = next.stale + (StaleReasons.COMPILE to remaining))
        }
    }

    fun markStale(reason: String, detail: StaleReason?) {
        update { it.copy(stale = if (detail == null) it.stale - reason else it.stale + (reason to detail)) }
    }

    fun markStaleOnce(reason: String, detail: StaleReason) {
        update { if (reason in it.stale) it else it.copy(stale = it.stale + (reason to detail)) }
    }

    fun markHiddenTabsStale() {
        update { state -> state.copy(tabs = state.tabs.map { if (it.key != state.activeTab && !it.stale) it.copy(stale = true) else it }) }
    }
}
