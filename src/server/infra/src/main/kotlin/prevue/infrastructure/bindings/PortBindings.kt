package prevue.infrastructure.bindings

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.ContributesTo
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.SingleIn
import prevue.infrastructure.compile.HotCompiler
import prevue.infrastructure.render.BootingEngine
import prevue.common.Clock
import prevue.application.port.Compiler
import prevue.application.port.GalleryShots
import prevue.infrastructure.store.FileGalleryShots
import prevue.application.port.LiveSessionFactory
import prevue.application.port.PreviewRenderer
import prevue.application.port.RendererMeter
import prevue.common.PrevueDispatchers
import prevue.application.port.ResourceValues

@ContributesTo(AppScope::class)
@BindingContainer
public object PortBindings {
    @Provides
    internal fun renderer(engine: BootingEngine): PreviewRenderer = engine

    @Provides
    internal fun rendererMeter(engine: BootingEngine): RendererMeter = engine

    @Provides
    internal fun sessions(engine: BootingEngine): LiveSessionFactory = engine

    @Provides
    internal fun compiler(compiler: HotCompiler): Compiler = compiler

    @Provides
    internal fun resources(values: LayeredValues): ResourceValues? = values

    @Provides @SingleIn(AppScope::class)
    internal fun galleryShots(paths: ServerPaths, dispatchers: PrevueDispatchers, clock: Clock): GalleryShots =
        FileGalleryShots(paths.gallery, dispatchers, clock = clock)
}
