package prevue.server

import prevue.application.domain.model.WatchRoot
import prevue.application.lang.PrevueDispatchers
import prevue.infrastructure.bindings.Watches
import prevue.watcher.FileWatcher
import prevue.watcher.BuildTargets
import prevue.watcher.WatchClient
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.ContributesTo
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.SingleIn
import prevue.application.service.Workspace
import prevue.infrastructure.bindings.EntryHooks
import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.bindings.TargetRepo
import prevue.infrastructure.bindings.InfraLog
import prevue.infrastructure.bindings.TargetCheckout
import prevue.infrastructure.bindings.WatchRoots
import prevue.application.lang.Clock
import prevue.application.port.EngineLog
import prevue.application.lang.MonotonicClock
import prevue.application.domain.model.ModuleGraph
import prevue.application.domain.model.ModuleInfo
import prevue.infrastructure.store.InMemoryWorkspaceStore

@ContributesTo(AppScope::class)
@BindingContainer
internal object ServerBindings {
    @Provides @SingleIn(AppScope::class)
    fun watchClient(watches: Watches, dispatchers: PrevueDispatchers, monotonic: MonotonicClock, clock: Clock): WatchClient? =
        if (!watches.watching) null else FileWatcher(
            watches.roots, watches.valueDirs, BuildTargets(watches.ownOut, watches.depOut, watches.resources, watches.buildFiles),
            dispatchers.io, monotonic::nowNs, clock::nowMs, clock::nowInstant,
        )

    @Provides
    fun infraLog(hooks: EntryHooks): InfraLog = InfraLog { hooks.log(it) }

    @Provides
    fun engineLog(hooks: EntryHooks): EngineLog = EngineLog { hooks.log(it) }

    @Provides
    fun monotonicClock(): MonotonicClock = SystemClocks.monotonic

    @Provides
    fun clock(): Clock = SystemClocks.wall

    @Provides @SingleIn(AppScope::class)
    fun workspace(module: ModuleInfo, graph: ModuleGraph, @WatchRoots roots: List<WatchRoot>, clock: Clock, monotonic: MonotonicClock): Workspace =
        Workspace(module, clock, graph, roots, InMemoryWorkspaceStore(), monotonic)

    @Provides
    fun targetRepo(target: TargetCheckout): TargetRepo =
        TargetRepo(target.outDir, app = { target.appName to target.appIcon }, branch = target::branch, reveal = target::reveal)
}
