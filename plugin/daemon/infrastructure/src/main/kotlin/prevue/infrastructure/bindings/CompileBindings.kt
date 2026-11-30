package prevue.infrastructure.bindings

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.ContributesTo
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.SingleIn
import prevue.infrastructure.compile.HotCompiler
import prevue.application.port.PrevueDispatchers
import prevue.application.port.MonotonicClock
import prevue.application.port.Clock

@ContributesTo(AppScope::class)
@BindingContainer
public object CompileBindings {
    @Provides @SingleIn(AppScope::class)
    internal fun compiler(
        toolchain: CompilerToolchain, dumps: Dumps, paths: DaemonPaths, closer: Closer, log: InfraLog, dispatchers: PrevueDispatchers,
        monotonic: MonotonicClock, clock: Clock,
    ): HotCompiler {
        val spec = dumps.target
        log("부트스트랩: ${spec.project} ${spec.variant} / kotlin module '${spec.kotlinModuleName}' / android.jar ${toolchain.androidJar.name}")
        val jars = CompilerJars.find(toolchain.compilerDir)
        return closer.own(HotCompiler(monotonic, clock, { dumps.specOf(it, paths) }, jars.jars, toolchain.bridge, jars.composePlugin, toolchain.androidJar,
            paths.overlay, paths.overlayModules, dispatchers))
    }
}
