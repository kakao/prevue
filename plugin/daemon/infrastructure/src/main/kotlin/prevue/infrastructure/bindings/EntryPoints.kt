package prevue.infrastructure.bindings

import java.io.File
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.Job
import prevue.infrastructure.controller.cli.FileCommands
import prevue.infrastructure.controller.http.EntryLog
import prevue.infrastructure.controller.http.Relay
import prevue.infrastructure.controller.http.Server
import prevue.infrastructure.controller.browser.FrameStreamer
import prevue.infrastructure.controller.browser.ViewerFeed
import prevue.infrastructure.controller.browser.BrowserPresenter
import prevue.infrastructure.controller.hotswap.HotSwapRunner

public class PrevueCheckout(internal val viewer: File, internal val root: String? = null) {
    internal val version: String? = File(viewer.absoluteFile.parentFile, "VERSION").takeIf { it.isFile }?.readText()?.trim()
}

public class TargetRepo(
    internal val outDir: File,
    internal val app: () -> Pair<String?, ByteArray?> = { null to null },
    internal val branch: (() -> String?)? = null,
    internal val reveal: (() -> Unit)? = null,
    internal val root: File? = null,
)

public class EntryHooks(
    internal val port: Int,
    public val log: (String) -> Unit = {},
    internal val onShutdown: () -> Unit = {},
)

@SingleIn(AppScope::class)
public class EntryPoints @Inject internal constructor(
    internal val server: Server,
    internal val feed: ViewerFeed,
    internal val frames: FrameStreamer,
    presenter: BrowserPresenter,
    internal val hotSwap: HotSwapRunner,
    private val relay: Relay,
    log: EntryLog,
    private val files: FileCommands,
) {
    private var fileRequests: Job? = null
    init {
        relay.scope.launch { presenter.state.collect(feed::pushState) }
        relay.scope.launch { presenter.events.collect(feed::pushUi) }
        relay.scope.launch { hotSwap.logs.collect(log::invoke) }
    }

    public val lastActivityNs: Long get() = server.lastActivityNs

    public fun start() {
        server.start()
        fileRequests = files.start(relay.scope, server::recordActivity)
        startWatching()
    }
    internal fun startWatching() = hotSwap.start(relay.scope)
    public fun announceRestart(): Unit = feed.announceRestart()
    public fun stopInputs(): Unit {
        fileRequests?.cancel()
        try { server.stopAccepting() } finally {
            try { feed.close() } finally { frames.stop() }
        }
    }
    public suspend fun awaitStopped() {
        frames.awaitStopped()
        server.awaitStopped()
        fileRequests?.join()
    }
    internal suspend fun stop() {
        try { stopInputs() } finally {
            relay.scope.cancel()
            relay.job.join()
            awaitStopped()
        }
    }
}
