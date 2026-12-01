package prevue.infrastructure.bindings

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.ContributesTo
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.SingleIn
import prevue.infrastructure.controller.browser.FrameStreamer
import prevue.infrastructure.controller.browser.ViewerFeed
import prevue.infrastructure.controller.browser.ViewerTarget
import java.nio.file.Path
import prevue.infrastructure.controller.cli.CliEndpoint
import prevue.infrastructure.controller.cli.FileCommands
import prevue.infrastructure.controller.http.EntryLog
import prevue.infrastructure.controller.http.HttpEndpoint
import prevue.infrastructure.controller.http.HttpSeat
import prevue.infrastructure.controller.http.HttpShutdown
import prevue.infrastructure.controller.http.LiveStats
import prevue.infrastructure.controller.http.Relay
import prevue.infrastructure.controller.http.Server
import prevue.application.service.Live
import prevue.application.port.PrevueDispatchers
import prevue.application.port.Clock
import prevue.application.port.MonotonicClock

@ContributesTo(AppScope::class)
@BindingContainer
public object EntryBindings {
    @Provides
    internal fun seat(hooks: EntryHooks, checkout: PrevueCheckout, target: TargetRepo): HttpSeat =
        HttpSeat(hooks.port, checkout.root, checkout.viewer, target.outDir, checkout.version)

    @Provides
    internal fun log(hooks: EntryHooks): EntryLog = EntryLog(hooks.log)

    @Provides @SingleIn(AppScope::class)
    internal fun viewerTarget(target: TargetRepo, checkout: PrevueCheckout): ViewerTarget =
        ViewerTarget(target.app, checkout.version, target.branch, target.reveal)

    @Provides @SingleIn(AppScope::class)
    internal fun frames(live: Live, relay: Relay, log: EntryLog, dispatchers: PrevueDispatchers, monotonic: MonotonicClock): FrameStreamer =
        FrameStreamer(monotonic, live.screen, live.watching, relay.scope, log::invoke, dispatchers)

    @Provides
    internal fun liveStats(live: Live, frames: FrameStreamer, feed: ViewerFeed): LiveStats = LiveStats {
        val report = live.frames.value
        mapOf(
            "frames" to report.stats, "frameTrace" to report.trace,
            "streamSubscribers" to frames.hasSubscribers, "stream" to frames.stats.value.toJson(),
            "viewers" to feed.viewerCount,
        )
    }

    @Provides
    internal fun shutdown(hooks: EntryHooks, feed: ViewerFeed): HttpShutdown = HttpShutdown { restart ->
        if (restart) feed.announceRestart()
        hooks.onShutdown()
    }

    @Provides
    internal fun fileCommands(
        target: TargetRepo, seat: HttpSeat, cli: CliEndpoint, clock: Clock, dispatchers: PrevueDispatchers, log: EntryLog,
    ): FileCommands {
        val home = Path.of(System.getenv("PREVUE_HOME")?.takeUnless(String::isEmpty) ?: "${System.getProperty("user.home")}/.prevue")
        return FileCommands(target.root, home, seat.port, cli, clock, dispatchers, log)
    }

    @Provides @SingleIn(AppScope::class)
    internal fun server(
        endpoints: Set<HttpEndpoint>, seat: HttpSeat, relay: Relay, dispatchers: PrevueDispatchers, monotonic: MonotonicClock, shutdown: HttpShutdown,
    ): Server = Server(monotonic, seat, endpoints.toList(), relay.scope.coroutineContext, dispatchers, shutdown)
}
