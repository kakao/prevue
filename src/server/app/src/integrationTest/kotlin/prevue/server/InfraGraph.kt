package prevue.server

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.DependencyGraph
import dev.zacsweers.metro.Provides
import kotlinx.coroutines.CoroutineScope
import prevue.application.service.Workspace
import prevue.infrastructure.bindings.PrevueCheckout
import prevue.infrastructure.bindings.Closer
import prevue.infrastructure.bindings.EntryHooks
import prevue.infrastructure.bindings.EntryPoints
import prevue.infrastructure.bindings.InfraConfig
import prevue.infrastructure.bindings.TargetCheckout
import prevue.application.service.HotReload
import prevue.application.service.ResourcePatches
import prevue.application.service.WorkspaceStatus
import prevue.application.service.Tabs
import prevue.common.PrevueDispatchers
import prevue.infrastructure.render.BootingEngine

@DependencyGraph(AppScope::class)
internal interface InfraGraph {
    val workspace: Workspace
    val target: TargetCheckout
    val client: prevue.watcher.WatchClient?
    val startServer: StartServer
    val entryPoints: EntryPoints
    val status: WorkspaceStatus
    val renderer: BootingEngine
    val tabs: Tabs
    val hotReload: HotReload
    val resourcePatches: ResourcePatches

    @DependencyGraph.Factory
    fun interface Factory {
        fun create(
            @Provides config: InfraConfig,
            @Provides scope: CoroutineScope,
            @Provides checkout: PrevueCheckout,
            @Provides hooks: EntryHooks,
            @Provides closer: Closer,
            @Provides dispatchers: PrevueDispatchers,
        ): InfraGraph
    }
}
