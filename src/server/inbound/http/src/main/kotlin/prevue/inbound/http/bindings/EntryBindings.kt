package prevue.inbound.http.bindings

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.ContributesTo
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.SingleIn
import prevue.inbound.http.controller.browser.FrameStreamer
import prevue.inbound.http.controller.browser.ViewerFeed
import prevue.inbound.http.controller.browser.ViewerTarget
import prevue.inbound.http.controller.http.EntryLog
import prevue.inbound.http.controller.InteractionController
import prevue.inbound.http.controller.PreviewController
import prevue.inbound.http.controller.Routes
import prevue.inbound.http.controller.StreamController
import prevue.inbound.http.controller.WorkspaceController
import prevue.inbound.http.controller.http.HttpEndpoint
import prevue.inbound.http.controller.http.HttpSeat
import prevue.inbound.http.controller.http.HttpShutdown
import prevue.inbound.http.controller.http.LiveStats
import prevue.inbound.http.controller.http.Relay
import prevue.inbound.http.controller.http.HttpGateway
import prevue.application.service.LivePreview
import prevue.common.PrevueDispatchers
import prevue.common.MonotonicClock

@ContributesTo(AppScope::class)
@BindingContainer
public object EntryBindings {
    @Provides
    internal fun seat(hooks: EntryHooks, checkout: PrevueCheckout, target: TargetRepo): HttpSeat =
        HttpSeat(hooks.port, checkout.root, checkout.viewer, target.outDir, hooks.access, checkout.version)

    @Provides
    internal fun log(hooks: EntryHooks): EntryLog = EntryLog(hooks.log)

    @Provides @SingleIn(AppScope::class)
    internal fun viewerTarget(target: TargetRepo, checkout: PrevueCheckout): ViewerTarget =
        ViewerTarget(target.app, checkout.version, target.branch, target.reveal)

    @Provides @SingleIn(AppScope::class)
    internal fun frames(live: LivePreview, relay: Relay, log: EntryLog, dispatchers: PrevueDispatchers, monotonic: MonotonicClock): FrameStreamer =
        FrameStreamer(monotonic, live.screen, live.watching, relay.scope, log::invoke, dispatchers)

    @Provides
    internal fun liveStats(live: LivePreview, frames: FrameStreamer, feed: ViewerFeed): LiveStats = LiveStats {
        val report = live.frames.value
        mapOf(
            "frames" to report.stats, "frameTrace" to report.trace,
            "streamSubscribers" to frames.hasSubscribers, "stream" to frames.stats.value.toJson(),
            "viewers" to feed.viewerCount,
        )
    }

    @Provides
    internal fun shutdown(hooks: EntryHooks, feed: ViewerFeed): HttpShutdown = HttpShutdown { restart ->
        if (restart) { feed.announceRestart(); (hooks.onRestart ?: hooks.onShutdown)() } else hooks.onShutdown()
    }

    @Provides @SingleIn(AppScope::class)
    internal fun router(
        preview: PreviewController, workspace: WorkspaceController, interaction: InteractionController,
        stream: StreamController, feed: ViewerFeed, target: ViewerTarget,
    ): HttpEndpoint {
        val routes = Routes()
        preview.register(routes)
        workspace.register(routes, feed, target)
        interaction.register(routes)
        stream.register(routes)
        return routes.build()
    }

    @Provides @SingleIn(AppScope::class)
    internal fun gateway(
        router: HttpEndpoint, seat: HttpSeat, relay: Relay, dispatchers: PrevueDispatchers, monotonic: MonotonicClock, shutdown: HttpShutdown,
    ): HttpGateway = HttpGateway(monotonic, seat, router, relay.scope.coroutineContext, dispatchers, shutdown)
}
