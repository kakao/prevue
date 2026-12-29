package prevue.infrastructure.bindings

import java.io.File
import prevue.infrastructure.controller.http.RequestAccess
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import prevue.application.domain.model.ShowResult
import prevue.infrastructure.controller.cli.FirstShow
import prevue.infrastructure.controller.http.EntryLog
import prevue.infrastructure.controller.http.Relay
import prevue.infrastructure.controller.http.HttpGateway
import prevue.infrastructure.controller.browser.FrameStreamer
import prevue.infrastructure.controller.browser.ViewerFeed
import prevue.infrastructure.controller.browser.BrowserPresenter

public class PrevueCheckout(internal val viewer: File, internal val root: String? = null) {
    internal val version: String? = File(viewer.absoluteFile.parentFile, "VERSION").takeIf { it.isFile }?.readText()?.trim()
}

public class TargetRepo(
    internal val outDir: File,
    internal val app: () -> Pair<String?, ByteArray?> = { null to null },
    internal val branch: (() -> String?)? = null,
    internal val reveal: (() -> Unit)? = null,
)

public class EntryHooks(
    internal val port: Int,
    internal val access: RequestAccess,
    public val log: (String) -> Unit = {},
    internal val onRestart: (() -> Unit)? = null,
    internal val onShutdown: () -> Unit = {},
)

@SingleIn(AppScope::class)
public class EntryPoints @Inject internal constructor(
    internal val gateway: HttpGateway,
    internal val feed: ViewerFeed,
    internal val frames: FrameStreamer,
    presenter: BrowserPresenter,
    internal val hotSwap: WatchInput,
    private val relay: Relay,
    private val firstShow: FirstShow,
    log: EntryLog,
) {
    init {
        relay.scope.launch { presenter.state.collect(feed::pushState) }
        relay.scope.launch { presenter.events.collect(feed::pushUi) }
        relay.scope.launch { hotSwap.logs.collect(log::invoke) }
    }

    public val lastActivityNs: Long get() = gateway.lastActivityNs

    public fun expectFirstShow(target: String, index: Int?): Unit = firstShow.expect(target, index)
    public suspend fun drawFirstShow(startedAtMs: Long): ShowResult = firstShow.draw(startedAtMs)

    public fun start(): Unit { gateway.start(); startWatching() }
    internal fun startWatching() = hotSwap.start(relay.scope)
    public fun announceRestart(): Unit = feed.announceRestart()
    public suspend fun flushRestart(): Unit = feed.flushRestart()
    public fun stopInputs(): Unit {
        try { gateway.stopAccepting() } finally {
            try { feed.close() } finally { frames.stop() }
        }
    }
    public suspend fun awaitStopped(): Unit { frames.awaitStopped(); gateway.awaitStopped() }
    internal suspend fun stop() {
        try { stopInputs() } finally {
            relay.scope.cancel()
            relay.job.join()
            awaitStopped()
        }
    }
}
