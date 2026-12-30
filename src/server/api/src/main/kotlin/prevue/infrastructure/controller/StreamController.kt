package prevue.infrastructure.controller

import dev.zacsweers.metro.Inject
import prevue.infrastructure.controller.browser.BrowserGallery
import prevue.infrastructure.controller.browser.FrameStreamer
import prevue.infrastructure.controller.browser.ViewerFeed
import prevue.infrastructure.controller.browser.ViewerTarget
import prevue.infrastructure.controller.http.HttpReply

@Inject
internal class StreamController(
    private val feed: ViewerFeed,
    private val frames: FrameStreamer,
    private val gallery: BrowserGallery,
    private val target: ViewerTarget,
) {
    fun register(routes: Routes) = with(routes) {
        read(ViewerRoute.EVENTS) { HttpReply.Stream("text/event-stream", feed.subscribe()) }
        read(ViewerRoute.STREAM) { HttpReply.Stream(FrameStreamer.CONTENT_TYPE, frames.subscribe(it.query("v"))) }
        enqueue(ViewerRoute.VIEWPORT) { body ->
            frames.viewport((body["width"] as? Number)?.toInt(), body["viewer"] as? String)
        }
        read(ViewerRoute.ICON) { png(target.identity.second, "max-age=3600") }
        images(ViewerRoute.SHOT) { id ->
            png(gallery.image(id)?.readBytes(), "max-age=31536000, immutable")
        }
    }

    private fun png(content: ByteArray?, cache: String): HttpReply =
        if (content == null) HttpReply.Empty(404) else HttpReply.Bytes(200, "image/png", cache, content)
}
