package prevue.infrastructure.bindings

import java.io.File
import prevue.application.domain.model.WatchRoot
import prevue.infrastructure.source.watchRoot
import kotlinx.coroutines.CoroutineScope
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.ContributesTo
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.Qualifier
import dev.zacsweers.metro.SingleIn
import prevue.infrastructure.source.ProjectFiles
import prevue.application.port.SourceFileRepository
import prevue.application.lang.PrevueDispatchers
import prevue.application.domain.model.ModuleGraph

@Qualifier
public annotation class WatchRoots

@ContributesTo(AppScope::class)
@BindingContainer
public object SourceBindings {
    @Provides @SingleIn(AppScope::class)
    internal fun sourceFiles(
        config: InfraConfig, dumps: Dumps, graph: ModuleGraph, scope: CoroutineScope, dispatchers: PrevueDispatchers, @WatchRoots roots: List<WatchRoot>,
    ): SourceFileRepository = ProjectFiles(dumps.target.repoRoot, graph, dispatchers, scope, roots, config.extraWatch)

    @Provides @SingleIn(AppScope::class)
    internal fun watches(config: InfraConfig, graph: ModuleGraph, dumps: Dumps, log: InfraLog): Watches =
        Watches.of(config, graph, dumps.target).also { if (it.watching) it.report(graph, log::invoke) }

    @Provides @SingleIn(AppScope::class) @WatchRoots
    internal fun watchRoots(watches: Watches): List<WatchRoot> =
        (watches.roots + watches.valueDirs).map(File::watchRoot).distinct()
}
