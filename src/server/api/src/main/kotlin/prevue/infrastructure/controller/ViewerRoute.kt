package prevue.infrastructure.controller

import prevue.infrastructure.controller.agent.command.Arg
import prevue.infrastructure.controller.agent.command.Focus
import prevue.infrastructure.controller.agent.command.Kind
import prevue.infrastructure.controller.agent.command.Touch
import prevue.infrastructure.controller.http.GALLERY_SHOT
import prevue.infrastructure.controller.http.STREAM_PATH

internal data class ViewerField(
    val name: String,
    val type: String,
    val required: Boolean = true,
    val nullable: Boolean = false,
    val choices: List<String> = emptyList(),
)

private fun Arg<*>.field(key: String = name, required: Boolean = true) = ViewerField(
    key,
    when (kind) {
        Kind.COUNT, Kind.NUMBER -> "number"
        Kind.SWITCH -> "boolean"
        Kind.WORD, Kind.CHOICE -> "string"
        else -> error("뷰어 입력에 없는 종류: $kind")
    },
    required, choices = limits.choices,
)

internal class ViewerVariant(val required: Arg<*>, vararg val optional: Arg<*>)

internal enum class ViewerMethod(val method: String) {
    GET("GET"), POST("POST"), ANY("GET"), EXCEPT_POST("GET"), FILE("GET"),
}

internal enum class ViewerReply(val completion: String) {
    ACCEPTED("accepted"), OPEN("validated"), POINT("result"), CATCHUP("result"), REVEAL("result"),
    APP("snapshot"), STATE("snapshot"), PROJECT_FILES("snapshot"), PREVIEW_FILES("snapshot"),
    CARD("result"), PNG("result"), EVENTS("subscription"), FRAMES("subscription"),
}

internal enum class ViewerRoute(
    val verb: ViewerMethod,
    val path: String,
    val reply: ViewerReply,
    vararg val fields: ViewerField,
    val variants: List<ViewerVariant> = emptyList(),
) {
    PROJECT_FILES(ViewerMethod.ANY, "/project-files.json", ViewerReply.PROJECT_FILES),
    PREVIEW_FILES(ViewerMethod.ANY, "/preview-files.json", ViewerReply.PREVIEW_FILES),
    CARD(ViewerMethod.GET, "/gallery/card", ViewerReply.CARD, ViewerField("file", "string")),
    OPEN(ViewerMethod.POST, "/viewer/open", ViewerReply.OPEN, ViewerField("file", "string"), ViewerField("fn", "string", required = false)),
    APP(ViewerMethod.ANY, "/app.json", ViewerReply.APP),
    STATE(ViewerMethod.EXCEPT_POST, "/viewer/state", ViewerReply.STATE),
    REVEAL(ViewerMethod.POST, "/viewer/reveal", ViewerReply.REVEAL),
    FOCUS(ViewerMethod.POST, "/viewer/focus", ViewerReply.ACCEPTED, Focus.index.field()),
    EXIT(ViewerMethod.POST, "/viewer/exit", ViewerReply.ACCEPTED),
    TAB(ViewerMethod.POST, "/viewer/tab", ViewerReply.ACCEPTED, ViewerField("key", "string")),
    CLOSE(ViewerMethod.POST, "/viewer/close", ViewerReply.ACCEPTED, ViewerField("key", "string")),
    CANCEL(ViewerMethod.POST, "/viewer/cancel", ViewerReply.ACCEPTED),
    POINT(
        ViewerMethod.POST, "/viewer/point", ViewerReply.POINT,
        ViewerField("fileName", "string"), ViewerField("line", "number"),
        ViewerField("node", "string", required = false, nullable = true),
        ViewerField("chain", "string[]", required = false), ViewerField("userChain", "string[]", required = false),
        ViewerField("bounds", "number[]", required = false), ViewerField("previewId", "string", required = false),
        ViewerField("origin", "string", required = false),
    ),
    CHOOSE(ViewerMethod.POST, "/viewer/choose", ViewerReply.POINT, ViewerField("path", "string")),
    CATCHUP(ViewerMethod.POST, "/viewer/catchup", ViewerReply.CATCHUP),
    TOUCH(ViewerMethod.POST, "/viewer/touch", ViewerReply.ACCEPTED, Touch.x.field(), Touch.y.field(), Touch.action.field("type", required = false)),
    WHEEL(
        ViewerMethod.POST, "/viewer/wheel", ViewerReply.ACCEPTED,
        Touch.x.field(), Touch.y.field(), ViewerField("dx", "number"), ViewerField("dy", "number"),
    ),
    RESIZE(
        ViewerMethod.POST, "/viewer/resize", ViewerReply.ACCEPTED,
        Focus.size.field(required = false), Focus.device.field(required = false),
        Focus.folded.field(required = false), Focus.orientation.field(required = false),
        variants = listOf(ViewerVariant(Focus.size), ViewerVariant(Focus.device, Focus.folded, Focus.orientation)),
    ),
    SYSTEM_UI(ViewerMethod.POST, "/viewer/systemUi", ViewerReply.ACCEPTED, Focus.systemUi.field()),
    EVENTS(ViewerMethod.GET, "/events", ViewerReply.EVENTS),
    STREAM(ViewerMethod.GET, STREAM_PATH, ViewerReply.FRAMES, ViewerField("v", "string", required = false)),
    VIEWPORT(
        ViewerMethod.POST, "/stream/viewport", ViewerReply.ACCEPTED,
        ViewerField("width", "number", required = false, nullable = true), ViewerField("viewer", "string", required = false),
    ),
    ICON(ViewerMethod.GET, "/app-icon.png", ViewerReply.PNG),
    SHOT(ViewerMethod.FILE, GALLERY_SHOT, ViewerReply.PNG),
}
