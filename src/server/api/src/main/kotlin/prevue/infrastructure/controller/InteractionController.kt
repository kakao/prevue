package prevue.infrastructure.controller

import dev.zacsweers.metro.Inject
import prevue.application.service.LivePreview
import prevue.infrastructure.controller.agent.command.Scroll
import prevue.infrastructure.controller.agent.command.Touch
import prevue.infrastructure.controller.agent.command.Type
import prevue.infrastructure.controller.agent.command.given
import prevue.infrastructure.controller.agent.requester
import prevue.infrastructure.controller.agent.verdict.Reply
import prevue.infrastructure.controller.agent.verdict.reply
import prevue.infrastructure.controller.browser.BrowserInput
import prevue.infrastructure.controller.http.float
import prevue.infrastructure.controller.http.int
import prevue.infrastructure.controller.http.mapper.toScreenSize
import prevue.infrastructure.controller.http.mapper.toSystemUi
import prevue.infrastructure.json.string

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
