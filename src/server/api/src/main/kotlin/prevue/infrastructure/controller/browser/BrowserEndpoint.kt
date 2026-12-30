package prevue.infrastructure.controller.browser

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.ContributesIntoSet
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import prevue.infrastructure.controller.http.mapper.toJson
import prevue.infrastructure.controller.http.mapper.toPointed
import prevue.infrastructure.controller.http.mapper.toScreenSize
import prevue.infrastructure.controller.http.mapper.toSystemUi
import prevue.infrastructure.json.string
import prevue.infrastructure.controller.http.HttpEndpoint
import prevue.infrastructure.controller.http.HttpReply
import prevue.infrastructure.controller.http.HttpRequest
import prevue.infrastructure.controller.http.float
import prevue.infrastructure.controller.http.int

@SingleIn(AppScope::class)
@ContributesIntoSet(AppScope::class)
public class BrowserEndpoint @Inject internal constructor(
    private val presenter: BrowserPresenter,
    private val tabs: BrowserTabs,
    private val gallery: BrowserGallery,
    input: BrowserInput,
    private val pointing: BrowserPointing,
    private val frames: FrameStreamer,
    private val feed: ViewerFeed,
    target: ViewerTarget,
) : HttpEndpoint {
    override val viewer: Boolean get() = true
    private val identity by lazy(target.app)
    private val version = target.version
    private val reveal = target.reveal

    override suspend fun route(request: HttpRequest): HttpReply? =
        live(request) ?: data(request) ?: galleryReply(request)

    private suspend fun live(request: HttpRequest): HttpReply? {
        val path = request.path
        val reading = request.method == "GET"
        val posting = request.method == "POST"
        return when {
            path == "/events" && reading -> HttpReply.Stream("text/event-stream", feed.subscribe())
            // 외부: WebKit 은 <img> 가 보던 MJPEG 를 src 를 바꾸거나 지워도 닫지 않는다
            path == "/stream" && reading -> HttpReply.Stream(FrameStreamer.CONTENT_TYPE, frames.subscribe(request.query("v")))
            path == "/stream/viewport" && posting -> viewport(request.body())
            path.startsWith("/viewer/") && posting -> intent(path.removePrefix("/viewer/"), request.body())
            else -> null
        }
    }

    private suspend fun data(request: HttpRequest): HttpReply? = when (request.path) {
        "/project-files.json" -> ok(tabs.sourceIndex()?.toJson() ?: emptyMap<String, Any?>())
        "/preview-files.json" -> ok(tabs.previewFiles(gallery::keptOf))
        "/viewer/state" -> ok(feed.stateJson(presenter.current()))
        "/app.json" -> ok(appJson())
        "/app-icon.png" -> if (request.method == "GET") png(identity.second, "max-age=3600") else null
        else -> null
    }

    private suspend fun galleryReply(request: HttpRequest): HttpReply? {
        val path = request.path
        return when {
            request.method != "GET" -> null
            path == "/gallery/card" -> galleryCard(request.query("file"))
            path.startsWith(SHOT) && path.endsWith(".png") ->
                png(gallery.image(path.removePrefix(SHOT).removeSuffix(".png"))?.readBytes(), "max-age=31536000, immutable")
            else -> null
        }
    }

    private suspend fun galleryCard(file: String?): HttpReply =
        file?.let { gallery.card(it) }?.let(::ok) ?: HttpReply.Json(404, mapOf("ok" to false))

    private fun viewport(body: Map<String, Any?>): HttpReply {
        frames.viewport((body["width"] as? Number)?.toInt(), body["viewer"] as? String)
        return ACCEPTED
    }

    private fun appJson() =
        mapOf("name" to identity.first, "icon" to (identity.second != null), "prevue" to version, "reveal" to (reveal != null))

    private fun png(content: ByteArray?, cache: String): HttpReply =
        if (content == null) HttpReply.Empty(404) else HttpReply.Bytes(200, "image/png", cache, content)

    private suspend fun intent(name: String, body: Map<String, Any?>): HttpReply {
        val fire = fireAndForget[name] ?: return answer(name, body)
        fire(body)
        return ACCEPTED
    }

    private val fireAndForget: Map<String, (Map<String, Any?>) -> Unit> = mapOf(
        "focus" to { body -> input.enterFocus(body.int("index")) },
        "exit" to { _ -> input.exitFocus() },
        "touch" to { body -> input.touch(body.string("type") ?: "tap", body.int("x"), body.int("y")) },
        "wheel" to { body -> input.wheel(body.int("x"), body.int("y"), body.float("dx"), body.float("dy")) },
        "cancel" to { _ -> pointing.cancelChoice() },
        "resize" to { body -> input.resize(requireNotNull(body.toScreenSize()) { "size나 device가 필요하다" }) },
        "systemUi" to { body -> input.systemUi(requireNotNull(body.toSystemUi()) { "systemUi가 필요하다" }) },
        "tab" to { body -> tabs.switchTab(requireNotNull(body.string("key")) { "key가 필요하다" }) },
        "close" to { body -> tabs.closeTab(requireNotNull(body.string("key")) { "key가 필요하다" }) },
    )

    private suspend fun answer(name: String, body: Map<String, Any?>): HttpReply = when (name) {
        "point" -> ok(pointing.point(
            requireNotNull(body.string("fileName")) { "fileName이 필요하다" }, body.int("line"), body.toPointed(),
        ).toJson())
        "choose" -> ok(pointing.choose(requireNotNull(body.string("path")) { "path가 필요하다" }).toJson())
        "open" -> ok(tabs.open(requireNotNull(body.string("file")) { "file(풀패스)이 필요하다" }, body.string("fn")?.takeIf { it.isNotEmpty() }).toJson())
        "reveal" -> revealRepo()
        "catchup" -> ok(mapOf("ok" to true, "treeUrl" to pointing.catchUp()))
        else -> HttpReply.Json(404, mapOf("ok" to false, "error" to "no intent $name"))
    }

    private fun revealRepo(): HttpReply {
        val open = reveal ?: return HttpReply.Json(404, mapOf("ok" to false, "error" to "열 수 없다"))
        open()
        return ACCEPTED
    }

    private fun ok(value: Any?): HttpReply = HttpReply.Json(200, value)

    private companion object {
        val ACCEPTED = HttpReply.Json(200, mapOf("ok" to true))
        const val SHOT = "/gallery/shot/"
    }
}
