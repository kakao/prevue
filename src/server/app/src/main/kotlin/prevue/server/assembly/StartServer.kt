package prevue.server

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import prevue.application.port.PreviewRenderer
import prevue.application.service.Workspace
import prevue.application.service.GalleryKeeper
import prevue.application.service.LivePreview
import prevue.application.service.QuietFill

@SingleIn(AppScope::class)
@Inject
internal class StartServer(
    private val ws: Workspace,
    private val renderer: PreviewRenderer,
    private val live: LivePreview,
    private val quietFill: QuietFill,
    private val galleryKeeper: GalleryKeeper,
    private val scope: CoroutineScope,
) {
    private val started = MutableStateFlow(false)

    operator fun invoke() {
        if (!started.compareAndSet(expect = false, update = true)) return
        renderer.protect { ws.now.keepIds() }
        quietFill.start()
        galleryKeeper.start()
        scope.launch { live.recordSettledShots() }
    }
}
