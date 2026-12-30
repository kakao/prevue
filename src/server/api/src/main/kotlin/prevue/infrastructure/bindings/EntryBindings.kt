package prevue.infrastructure.bindings

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.BindingContainer
import dev.zacsweers.metro.ContributesTo
import dev.zacsweers.metro.Provides
import dev.zacsweers.metro.SingleIn
import prevue.infrastructure.controller.browser.FrameStreamer
import prevue.infrastructure.controller.browser.ViewerFeed
import prevue.infrastructure.controller.browser.ViewerTarget
import prevue.infrastructure.controller.http.EntryLog
import prevue.infrastructure.controller.InteractionController
import prevue.infrastructure.controller.PreviewController
import prevue.infrastructure.controller.Routes
import prevue.infrastructure.controller.StreamController
import prevue.infrastructure.controller.WorkspaceController
import prevue.infrastructure.controller.http.HttpEndpoint
import prevue.infrastructure.controller.http.HttpSeat
import prevue.infrastructure.controller.http.HttpShutdown
import prevue.infrastructure.controller.http.LiveStats
import prevue.infrastructure.controller.http.Relay
import prevue.infrastructure.controller.http.HttpGateway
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
