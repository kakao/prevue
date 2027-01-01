package prevue.domain.model

data class WorkspaceState(
    val current: PreviewSpec? = null,
    val shownBy: String = "",
    val shownAt: String = "",
    val lastResult: LastResult? = null,
    val board: Board? = null,
    val interactive: Boolean = false,
    val focusAttachedAt: Long? = null,
    val renderModules: Set<String> = emptySet(),
    val selection: Selection? = null,
    val selectionTab: String? = null,
    val tabs: List<Tab> = emptyList(),
    val activeTab: String? = null,
    val stale: Map<String, StaleReason> = emptyMap(),
    val lastRenderMs: Long = 0L,
    val lastRenderNs: Long = 0L,
    val compiledMtime: Map<WatchedId, Pair<Long, Long>> = emptyMap(),
    val newFiles: Set<SourceId> = emptySet(),
    val seedFiles: Set<SourceId> = emptySet(),
    val failedSources: Set<SourceId> = emptySet(),
    val openedAtMs: Long = 0L,
    val lastCompileFailure: ReloadResult.CompileFailed? = null,
    val lastCompileFailureAtMs: Long = 0L,
    val work: Work? = null,
    val lastShown: LastResult? = null,
    val boardFill: BoardFill? = null,
    val warm: Boolean = false,
    val cardOverride: CardOverride? = null,
    val postures: Postures? = null,
    val postureRound: Long = 0,
    val reopensToResize: String? = null,
    val asidesEndedAt: AsideRound? = null,
    val lastResultRound: BoardRound? = null,
) {
    fun asideRound(): AsideRound? =
        board?.takeIf { interactive }?.let { AsideRound(it.epoch, it.gen, it.focus, livePostures()?.round, shownTarget()?.second) }

    fun asidesEnded(): Boolean {
        val round = asidesEndedAt?.takeIf { it == asideRound() } ?: return false
        return board?.cards.orEmpty().none { it.writing(round.gen) != null }
    }

    fun sized(spec: PreviewSpec): PreviewSpec = overrideOf(spec)?.applyTo(spec) ?: spec

    private fun shownOverride(): CardOverride? = (board?.focusCard?.spec ?: current)?.let(::overrideOf)

    fun shownSize(): ScreenSize? = shownOverride()?.size?.takeUnless { it == ScreenSize.Original }

    fun shownSystemUi(): SystemUiState? {
        val spec = board?.takeIf { interactive }?.focusCard?.spec ?: return null
        val bars = sized(spec).systemBars as? SystemBars.Shown
        return SystemUiState(
            shownOverride()?.systemUi ?: SystemUi.ANNOTATED, spec.systemBars is SystemBars.Shown, bars, bars != null,
            shownOverride()?.edgeToEdge ?: EdgeToEdge.AUTO,
        )
    }

    fun shownDeviceInsets(): DeviceInsetState? = (shownSize() as? ScreenSize.Device)?.takeIf { interactive }?.let(::DeviceInsetState)

    fun shownTarget(): Pair<PreviewSpec, ScreenSize>? {
        val shown = board?.takeIf { interactive } ?: return null
        val spec = shown.focusCard.spec
        return (overrideOf(spec)?.base(spec) ?: spec) to (shownSize() ?: ScreenSize.Original)
    }

    private fun overrideOf(spec: PreviewSpec): CardOverride? = cardOverride?.takeIf { it.previewId == spec.previewId }

    fun livePostures(): Postures? {
        val (base, _) = shownTarget() ?: return null
        return postures?.takeIf {
            it.spec.previewId == base.previewId && it.spec.systemBars == base.systemBars
        }
    }

    fun activeTabOrNull(): Tab? = activeTab?.let { k -> tabs.firstOrNull { it.key == k } }

    fun tabViews(): List<TabView> = tabs.map {
        TabView(it.key, it.file, it.file.module, it.key == activeTab, it.stale, it.vacant, it.file.sourceSet)
    }

    fun keepIds(): Set<String> =
        (board?.cards?.map { it.spec.previewId }.orEmpty() + listOfNotNull(current?.previewId) + livePostures()?.ids().orEmpty()).toSet()

    fun withTab(tab: Tab): WorkspaceState =
        copy(tabs = if (tabs.any { it.key == tab.key }) tabs.map { if (it.key == tab.key) tab else it } else tabs + tab, activeTab = tab.key)

    fun withCard(epoch: BoardEpoch, index: Int, write: CardWrite, result: CardResult.Completed?): WorkspaceState {
        fun ended(shown: Board?): Board? = if (shown?.epoch == epoch) shown.end(index, write, result) else shown
        return copy(board = ended(board), tabs = if (tabs.any { it.board?.epoch == epoch }) tabs.map { it.copy(board = ended(it.board)) } else tabs)
    }

    fun withLastResult(result: LastResult): WorkspaceState = copy(lastResult = result, lastResultRound = board?.round)

    fun withFill(fill: BoardFill): WorkspaceState = copy(boardFill = fill)

    fun withPosture(round: Long, size: ScreenSize, shot: Shot): WorkspaceState = withPostures(round) { ps, shown -> ps.with(shown, size, shot) }

    fun withMiss(round: Long, size: ScreenSize): WorkspaceState = withPostures(round) { ps, shown -> ps.missed(shown, size) }

    private fun withPostures(round: Long, edit: (Postures, ScreenSize) -> Postures): WorkspaceState =
        postures?.takeIf { it.round == round }?.let { ps -> shownTarget()?.let { copy(postures = edit(ps, it.second)) } } ?: this

    fun withInteractive(override: CardOverride?): WorkspaceState = copy(interactive = true, focusAttachedAt = null, cardOverride = override)

    fun focusInteractive(index: Int, size: ScreenSize? = null, systemUi: SystemUi? = null, edgeToEdge: EdgeToEdge? = null): WorkspaceState {
        val board = checkNotNull(board)
        val id = board.cards[index].spec.previewId
        return copy(board = board.focusOn(index)).withInteractive(adjustedOverride(id, size, systemUi, edgeToEdge))
    }

    fun adjustedOverride(previewId: String, size: ScreenSize?, systemUi: SystemUi?, edgeToEdge: EdgeToEdge?): CardOverride? =
        (cardOverride?.takeIf { it.previewId == previewId } ?: CardOverride(previewId)).with(size, systemUi, edgeToEdge)

    fun withoutInteractive(): WorkspaceState =
        copy(interactive = false, focusAttachedAt = null, cardOverride = null, asidesEndedAt = null)

    fun withNothingShown(): WorkspaceState = withoutInteractive().copy(board = null, current = null)

    fun withoutFailed(done: Set<SourceId>): WorkspaceState {
        val left = failedSources - done
        val failure = lastCompileFailure?.let { it.copy(read = it.read.filterKeys(left::contains)) }?.takeIf { it.read.isNotEmpty() }
        return copy(failedSources = left, lastCompileFailure = failure)
    }

    fun withCreated(added: List<SourceId>, gone: Set<SourceId>, seeded: Boolean): WorkspaceState = copy(
        newFiles = (newFiles + added) - gone,
        seedFiles = if (seeded) seedFiles + added else seedFiles - gone,
    )
}

data class AsideRound(val epoch: BoardEpoch, val gen: Int, val focus: Int, val postures: Long?, val shown: ScreenSize?)
