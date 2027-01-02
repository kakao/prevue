package prevue.domain.model

data class Shot(
    val out: RenderOutput,
    val compile: CompileResult?,
    val totalMs: Long,
    val by: String,
    val artifactRevision: Long,
) {
    val ok: Boolean get() = out.ok
}

data class SaveTiming(val detectMs: Long, val waitMs: Long)

sealed interface LastResult {
    val ok: Boolean
    val stale: Map<String, StaleReason>
    val image: RenderArtifact?
    val tree: RenderArtifact?
}

sealed interface ShotResult : LastResult {
    val shot: Shot
    override val ok get() = shot.ok
    override val image get() = shot.out.image
    override val tree get() = shot.out.tree
}

sealed interface OpenResult {
    val ok: Boolean
    val tab: TabMove?
    val closedTab: String?

    data class Held(
        val board: WaitResult.BoardDone,
        override val tab: TabMove? = null,
        override val closedTab: String? = null,
    ) : OpenResult {
        override val ok = false
    }
}

data class ShowResult(
    override val shot: Shot,
    override val stale: Map<String, StaleReason>,
    val atMs: Long? = null,
    val frames: Int? = null,
    val settled: Boolean? = null,
    val timing: SaveTiming? = null,
    val saveToScreenMs: Long? = null,
    override val tab: TabMove? = null,
    override val closedTab: String? = null,
    val startedAtMs: Long? = null,
    val coldMs: Long? = null,
    val lines: Int? = null,
) : ShotResult, OpenResult {
    override val ok get() = shot.ok
}

data class Settled(
    override val shot: Shot,
    override val stale: Map<String, StaleReason>,
    val frameStats: Map<String, Any?>,
) : ShotResult

sealed interface ReloadResult {
    data class Rendered(val result: ShowResult) : ReloadResult

    data class CompileFailed(
        val preview: PreviewSpec,
        val compile: CompileResult,
        override val stale: Map<String, StaleReason>,
        val totalMs: Long,
        val by: String,
        val timing: SaveTiming?,
        val lines: Int? = null,
        val read: Map<SourceId, Long> = emptyMap(),
    ) : ReloadResult, LastResult {
        val sources: Set<SourceId> get() = read.keys
        override val ok = false
        override val image: RenderArtifact? = null
        override val tree: RenderArtifact? = null
    }

    data object NothingShown : ReloadResult

    data class Unchanged(val files: List<String>) : ReloadResult

    data class ResourcesStale(val files: List<String>, val why: Phrase, val stale: Map<String, StaleReason>) : ReloadResult

    data class NeedsGradleBuild(val files: List<String>, val why: Phrase, val stale: Map<String, StaleReason>) : ReloadResult
}

sealed interface CardResult {
    val index: Int

    sealed interface Completed : CardResult {
        val ok: Boolean
    }

    data class Drawn(override val index: Int, val shot: Shot, val cached: Boolean = false) : Completed {
        override val ok get() = shot.ok
    }

    data class WriteFailed(override val index: Int, val message: Phrase, val cached: Boolean = false) : Completed {
        override val ok = false
    }

    data class Skipped(override val index: Int, val reason: SkipReason) : CardResult

    data class Pending(override val index: Int) : CardResult
}

enum class SkipReason { INTERACTIVE, RELOAD }

sealed interface ActionResult

sealed interface FocusResult : ActionResult {
    val index: Int
    data class On(override val index: Int, val result: ShowResult, val size: ScreenSize?) : FocusResult
    data class Off(override val index: Int) : FocusResult
}

sealed interface TouchResult : ActionResult {
    data class Settled(val result: ShowResult, val inputSent: Boolean, val aim: Aim? = null, val point: List<Int>? = null) : TouchResult
    data class Sent(val type: String, val x: Int, val y: Int, val by: String) : TouchResult
    data class Missed(val miss: Miss) : TouchResult
}

data class Aim(val at: String, val index: Int, val of: Int, val node: ViewNode, val x: Int, val y: Int)

sealed interface Miss {
    val at: String
    data class BadAt(override val at: String) : Miss
    data class Choose(override val at: String, val candidates: List<Numbered>, val mixedLists: Boolean = false, val total: Int? = null) : Miss
    data class NoSuch(override val at: String, val nth: Int, val candidates: List<Numbered>, val total: Int? = null) : Miss
    data class OffScreen(override val at: String, val candidates: List<Numbered>) : Miss
    data class Covered(override val at: String, val by: Coverer?) : Miss
    data class Behind(override val at: String, val by: Coverer?) : Miss
    data class Missing(override val at: String) : Miss
    data class Broken(override val at: String, val delivery: InputDelivery) : Miss
}

sealed interface ScrollResult : ActionResult {
    data class Settled(
        val result: ShowResult, val inputSent: Boolean, val container: Container?, val moved: Boolean,
        val appeared: List<SeenItem> = emptyList(), val disappeared: List<GoneItem> = emptyList(),
        val target: ActionOutcome? = null, val found: SeenItem? = null, val passed: List<GoneItem> = emptyList(),
    ) : ScrollResult {
        val sought get() = target != null
    }
    data class Missed(val miss: Miss) : ScrollResult
}

data class Container(val at: String?, val box: List<Int>, val axis: String, val list: ListSummary? = null)

data class ListSummary(val total: Int, val first: Int?, val last: Int?, val canScrollForward: Boolean?, val canScrollBackward: Boolean?)

data class SeenItem(val index: Int?, val key: Any?, val box: List<Int>?, val visible: Double, val at: String?, val semantics: Semantics?)

data class GoneItem(val index: Int?, val key: Any?, val semantics: Semantics?)

sealed interface TextEntry {
    enum class Commit : TextEntry { ACCEPTED, DECLINED }
}

sealed interface TypeResult : ActionResult {
    data class Settled(val result: ShowResult, val commit: TextEntry.Commit?) : TypeResult
    sealed interface Rejected : TypeResult, TextEntry { val why: String }
    data class NoField(override val why: String) : Rejected
    data class InputFailed(override val why: String, val delivery: InputDelivery) : Rejected
}

sealed interface ExternalResult {
    data class Noted(val stale: Map<String, StaleReason>) : ExternalResult
    data object NoPreview : ExternalResult
    data object OutputsGone : ExternalResult
    data object BuildPending : ExternalResult
    data class Redrawn(val result: ShowResult) : ExternalResult
}

sealed interface WaitResult {
    val stale: Map<String, StaleReason>
    val waitedMs: Long

    data class BoardDone(
        val file: SourceFile, val gen: Int, val complete: Boolean, override val waitedMs: Long,
        override val stale: Map<String, StaleReason>, val cards: List<CardView>, val interactiveCard: Int? = null,
        val asidesEnded: Boolean = false,
    ) : WaitResult {
        internal constructor(
            board: Board, waitedMs: Long, stale: Map<String, StaleReason>, interactive: Boolean, asidesEnded: Boolean,
        ) : this(
            board.file, board.gen, board.hasAllResults, waitedMs, stale, board.cardViews(),
            interactiveCard = board.focus.takeIf { interactive }, asidesEnded = asidesEnded,
        )
    }

    data class Single(val last: LastResult?, override val waitedMs: Long) : WaitResult {
        override val stale get() = last?.stale.orEmpty()
    }

    data class CompileFailed(val failure: ReloadResult.CompileFailed, override val waitedMs: Long, override val stale: Map<String, StaleReason>) : WaitResult

    data class TimedOut(
        val stage: Stage, val limitMs: Long, override val waitedMs: Long, override val stale: Map<String, StaleReason>,
        val board: BoardView?, val buildPending: Boolean = false,
    ) : WaitResult {
        enum class Stage { COMPILE, RECOMPILE, BOARD }
    }
}
