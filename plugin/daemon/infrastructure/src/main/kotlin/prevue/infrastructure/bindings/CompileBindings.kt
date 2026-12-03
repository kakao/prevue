package prevue.infrastructure.bindings

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.ContributesTo
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.SingleIn
import prevue.infrastructure.compile.HotCompiler
import prevue.infrastructure.compile.CompilerClasspath
import prevue.application.port.PrevueDispatchers
import prevue.application.port.MonotonicClock
import prevue.application.port.Clock

@ContributesTo(AppScope::class)
@BindingContainer
public object CompileBindings {
    @Provides @SingleIn(AppScope::class)
    internal fun compiler(boot: CompilerBoot, closer: Closer): HotCompiler = closer.own(boot.open())
}

@Inject
internal class CompilerBoot(
    private val toolchain: CompilerToolchain,
    private val dumps: Dumps,
    private val paths: DaemonPaths,
    private val log: InfraLog,
    private val dispatchers: PrevueDispatchers,
    private val monotonic: MonotonicClock,
    private val clock: Clock,
) {
    fun open(): HotCompiler {
        val spec = dumps.target
        log("부트스트랩: ${spec.project} ${spec.variant} / kotlin module '${spec.kotlinModuleName}' / android.jar ${toolchain.androidJar.name}")
        val jars = CompilerJars.find(toolchain.compilerDir)
        val classpath = CompilerClasspath(jars.jars + toolchain.bridge, jars.composePlugin, toolchain.androidJar)
        return HotCompiler(monotonic, clock, { dumps.specOf(it, paths) }, classpath, paths.overlay, paths.overlayModules, dispatchers)
    }
}
