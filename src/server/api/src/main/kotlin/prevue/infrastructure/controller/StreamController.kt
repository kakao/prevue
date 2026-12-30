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
        get("/events") { HttpReply.Stream("text/event-stream", feed.subscribe()) }
        get("/stream") { HttpReply.Stream(FrameStreamer.CONTENT_TYPE, frames.subscribe(it.query("v"))) }
        post("/stream/viewport") { body ->
            frames.viewport((body["width"] as? Number)?.toInt(), body["viewer"] as? String)
            accepted
        }
        get("/app-icon.png") { png(target.identity.second, "max-age=3600") }
        get(Routes.SHOT_PATTERN) { request ->
            val id = request.path.removePrefix(Routes.SHOT).removeSuffix(".png")
            png(gallery.image(id)?.readBytes(), "max-age=31536000, immutable")
        }
    }

    private fun png(content: ByteArray?, cache: String): HttpReply =
        if (content == null) HttpReply.Empty(404) else HttpReply.Bytes(200, "image/png", cache, content)
}
