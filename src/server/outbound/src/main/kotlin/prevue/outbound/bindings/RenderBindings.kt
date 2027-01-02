package prevue.outbound.bindings

import prevue.common.MonotonicClock
import java.io.File
import kotlinx.coroutines.CoroutineScope
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.ContributesTo
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.SingleIn
import prevue.common.runCatchingCancellable
import prevue.outbound.compile.HotCompiler
import prevue.outbound.dump.ClasspathSpec
import prevue.outbound.render.ApkWithAssets
import prevue.outbound.render.BootingEngine
import prevue.outbound.render.RenderEngine
import prevue.outbound.source.SourcePreviewRepository
import prevue.application.port.PreviewRepository
import prevue.common.PrevueDispatchers

@ContributesTo(AppScope::class)
@BindingContainer
public object RenderBindings {
    @Provides @SingleIn(AppScope::class)
    internal fun renderSpec(dumps: Dumps, compiler: HotCompiler, log: InfraLog): ClasspathSpec {
        val (spec, onApp) = ClasspathSpec.forRender(dumps.home, dumps.app, compiler.overlayDir)
        val app = dumps.app
        if (app != null && !onApp) log("${app.project}가 ${dumps.home.project}를 담지 않는다 — 모듈 클래스패스에 ${app.project}의 리소스를 빌려 그린다")
        return spec
    }

    @Provides @SingleIn(AppScope::class)
    internal fun engine(boot: EngineBoot, paths: ServerPaths, scope: CoroutineScope, closer: Closer, dispatchers: PrevueDispatchers): BootingEngine =
        closer.own(BootingEngine(scope, paths.out, dispatchers, boot::boot), BootingEngine::close, BootingEngine::abandon)

    @Provides @SingleIn(AppScope::class)
    internal fun previews(renderSpec: ClasspathSpec, compiler: HotCompiler): PreviewRepository =
        SourcePreviewRepository(renderSpec.classPath, compiler.fingerprints)
}

public class EngineBoot @Inject internal constructor(
    private val monotonic: MonotonicClock,
    private val config: InfraConfig,
    private val renderSpec: ClasspathSpec,
    private val paths: ServerPaths,
    private val log: InfraLog,
    private val dispatchers: PrevueDispatchers,
) {
    internal fun boot(): RenderEngine {
        val original = File(renderSpec.resourceApkPath)
        val t = monotonic.nowNs()
        val apk = runCatchingCancellable { ApkWithAssets.of(original, renderSpec.assetsDirs.map(::File), paths.mine) }
            .onFailure { log("CMP 리소스를 리소스 APK에 합치지 못해 원본으로 그린다 — Res 글꼴 · 문자열이 빠진다: $it") }
            .getOrDefault(original)
        if (apk != original) log("리소스 APK에 CMP 리소스를 합친 사본 ${monotonic.elapsedMs(t)}ms: $apk")
        return RenderEngine(monotonic, renderSpec, config.layoutlib, paths.out, dispatchers, apk).apply { preloadNext = config.preload }.also { engine ->
            log("렌더러 준비 ${engine.bootstrapMs}ms")
        }
    }
}
