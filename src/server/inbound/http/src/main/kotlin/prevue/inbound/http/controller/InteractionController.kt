package prevue.inbound.http.controller

import dev.zacsweers.metro.Inject
import prevue.application.service.LivePreview
import prevue.inbound.http.controller.agent.command.Scroll
import prevue.inbound.http.controller.agent.command.Touch
import prevue.inbound.http.controller.agent.command.Type
import prevue.inbound.http.controller.agent.command.given
import prevue.inbound.http.controller.agent.requester
import prevue.inbound.http.controller.agent.verdict.Reply
import prevue.inbound.http.controller.agent.verdict.reply
import prevue.inbound.http.controller.browser.BrowserInput
import prevue.inbound.http.controller.http.float
import prevue.inbound.http.controller.http.int
import prevue.json.string

@Inject
internal class InteractionController(
    private val live: LivePreview,
    private val input: BrowserInput,
) {
    fun register(routes: Routes) = with(routes) {
        command(Touch, handle = ::touch)
        command(Scroll, handle = ::scroll)
        command(Type, handle = ::type)
        enqueue(ViewerRoute.TOUCH) { body -> body.coordinates(body.string("type"), input::touch) }
        enqueue(ViewerRoute.WHEEL) { input.wheel(it.int(Touch.x.name), it.int(Touch.y.name), it.float("dx"), it.float("dy")) }
        enqueue(ViewerRoute.RESIZE) { input.resize(requireNotNull(it.toScreenSize()) { "size나 device가 필요하다" }) }
        enqueue(ViewerRoute.SYSTEM_UI) { input.systemUi(requireNotNull(it.toSystemUi()) { "systemUi가 필요하다" }) }
    }

    private inline fun <T> Body.coordinates(action: String?, send: (String, Int, Int) -> T): T =
        send(action ?: "tap", int(Touch.x.name), int(Touch.y.name))

    private suspend fun touch(body: Body): Reply {
        val action = body.given(Touch.action)
        val by = body.requester()
        val settle = body.given(Touch.noSettle) != true
        val touched = body.given(Touch.at)?.let { live.touchAt(it, action ?: "tap", by, settle) }
            ?: body.coordinates(action) { type, x, y ->
                live.touch(type, x, y, by, settle, thumb = body.given(Touch.thumb) == true)
            }
        return touched.reply()
    }

    private suspend fun scroll(body: Body): Reply {
        val scrolled = live.scroll(
            body.given(Scroll.amount)?.toDouble(), body.given(Scroll.horizontal) == true, body.given(Scroll.at),
            body.requester(), body.given(Scroll.until),
        )
        return scrolled.reply()
    }

    private suspend fun type(body: Body): Reply {
        val typed = live.type(body.given(Type.text) ?: "", body.requester())
        return typed.reply()
    }
}
