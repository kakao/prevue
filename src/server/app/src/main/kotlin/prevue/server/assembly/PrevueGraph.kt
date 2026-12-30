package prevue.server

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.DependencyGraph
import dev.zacsweers.metro.Provides
import kotlinx.coroutines.CoroutineScope
import prevue.inbound.http.bindings.EntryHooks
import prevue.inbound.http.bindings.EntryPoints
import prevue.inbound.http.bindings.PrevueCheckout
import prevue.outbound.bindings.Closer
import prevue.outbound.bindings.CompilerWarmUp
import prevue.outbound.bindings.InfraConfig
import prevue.outbound.bindings.RendererLoss
import prevue.application.service.HotReload
import prevue.application.service.ResourcePatches
import prevue.application.service.PreviewCatalog
import prevue.application.service.WorkspaceStatus
import prevue.application.service.Watchers
import prevue.common.PrevueDispatchers

@DependencyGraph(AppScope::class)
internal interface PrevueGraph {
    val rendererLoss: RendererLoss
    val startServer: StartServer
    val resourcePatches: ResourcePatches
    val hotReload: HotReload
    val status: WorkspaceStatus
    val catalog: PreviewCatalog
    val watchers: Watchers
    val entryPoints: EntryPoints
    val compilerWarmUp: CompilerWarmUp

    @DependencyGraph.Factory
    fun interface Factory {
        fun create(
            @Provides config: InfraConfig,
            @Provides scope: CoroutineScope,
            @Provides checkout: PrevueCheckout,
            @Provides hooks: EntryHooks,
            @Provides closer: Closer,
            @Provides dispatchers: PrevueDispatchers,
        ): PrevueGraph
    }
}
