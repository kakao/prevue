package prevue.infrastructure.controller.agent.command

import prevue.domain.model.DeviceOrientation
import prevue.domain.model.SystemUi
import prevue.infrastructure.controller.agent.command.Arg.Use

internal object Selection : Command(
    "selection", Runs.Route("GET", "/selection"), Section.LIVE,
    Tool(
        "Where the person last pointed in the viewer — file:line and ancestor chain. Read it when they say \"this\" or " +
            "\"here\". exitCode 1 means nothing was pointed at: ask them to point, don't guess.",
        readOnly = true,
    ),
) {
    val ref = switch("ref")
    override val summary = "where the person last pointed in the viewer — file:line and ancestor chain"
}

internal object Focus : Command(
    "focus", Runs.Route("POST", "/focus"), Section.LIVE,
    Tool(
        "Turn a card interactive (on) or back to the board (off), or change its size · device · orientation · system UI. " +
            "The person may be using it — think before turning it off. Its image comes inline. " +
            "exitCode 1 with actionSucceeded:true means it changed but the image failed or isn't current.",
        pictures = Pictures.LIVE,
    ),
) {
    val index = count("index", Limits(min = 0), CARD_INDEX)
    val on = switch("on", Use(opposite = "off"))
    val off = switch("off", Use(opposite = "on"))
    val size = text("size", Kind.WORD)
    val device = text("device", Kind.WORD)
    val folded = switch("folded")
    val orientation = choice("orientation", DeviceOrientation.entries.map { it.key })
    val systemUi = choice("systemUi", SystemUi.entries.map { it.key })
    val edgeToEdge = choice("edgeToEdge", listOf("auto", "on"))
    override val summary =
        "turns a card interactive on and off · size / device change that card's screen size · " +
        "orientation selects the device's direction; systemUi toggles bars for non-device sizes; " +
        "edgeToEdge on models apps that opt in"
    override val rules = listOf(Rule.NotBoth(listOf(listOf(on), listOf(off))))
}

internal object Touch : Command(
    "touch", Runs.Route("POST", "/touch"), Section.LIVE,
    Tool(
        "Touch the interactive card — at presses the node of a line, or x · y in PNG pixels (with thumb, read from the inline " +
            "image; the settled response's point is the PNG pixel pressed). The settled image comes inline; " +
            "settled:false means it didn't stop in 3 seconds. need:\"choose\" means that line has several nodes — call again " +
            "with a matches entry's at. inputSent:false means it wasn't pressed: it isn't on screen (scroll first), " +
            "or coveredBy takes the touch there (scroll it clear, close the popup or dialog, or aim at coveredBy's at). " +
            "exitCode 1 with inputSent:true means it was pressed but the image failed or isn't current — don't press again, read failure and stale.",
        pictures = Pictures.LIVE,
    ),
) {
    val at = text("at", Kind.WORD, Use(LINE_TARGET))
    val x = number("x")
    val y = number("y")
    val thumb = switch("thumb", Use("x · y are read from the inline image."))
    val action = choice("action", listOf("tap", "press", "drag", "release", "long"))
    val noSettle = switch("noSettle")
    override val summary =
        "presses the node of that line on the interactive card (x and y take PNG pixel coordinates) · long is a long press"
    override val rules = listOf(
        Rule.ExactlyOne(listOf(listOf(at), listOf(x, y))),
        Rule.OnlyWith(thumb, listOf(x, y)),
    )
}

internal object Scroll : Command(
    "scroll", Runs.Route("POST", "/scroll"), Section.LIVE,
    Tool(
        "Scroll the interactive card by screens (default 1, negative is up · left). While a dialog or menu is open, that is what " +
            "scrolls; exitCode 1 with coveredBy means it is over the at container — close it, or scroll it without at. until stops " +
            "when that target is fully visible, in a popup too. The settled image comes inline; settled:false means it didn't stop in 3 seconds. " +
            "exitCode 1 with actionSucceeded:true means it scrolled but the image failed or isn't current — don't scroll again for that.",
        pictures = Pictures.LIVE,
    ),
) {
    val amount = number("amount", Limits(min = -10, max = 10))
    val horizontal = switch("horizontal")
    val at = text("at", Kind.WORD, Use(LINE_TARGET))
    val until = text("until", Kind.TEXT, Use("<file>:<line>[#N], or text to find."))
    override val summary =
        "scrolls by that many screens with the wheel · horizontal sideways · at the container to scroll · " +
        "until stops when the target is fully visible"
}

internal object Type : Command(
    "type", Runs.Route("POST", "/type"), Section.LIVE,
    Tool(
        "Type into the focused text field of the interactive card — touch the field first. The settled image comes inline. " +
            "inputSent:true means the text was sent — don't type it again even on exitCode 1. With actionSucceeded:true only the image failed or " +
            "isn't current; with actionSucceeded:false or inputSent:null check the image with render before typing again.",
        pictures = Pictures.LIVE,
    ),
) {
    val text = text("text", Kind.TEXT, Use(required = true))
    override val summary = "types into the focused text field — press the field with touch using at first"
}

internal object Open : Command(
    "open", Runs.Client, Section.LIVE,
    Tool("Open the viewer in the browser again. If opened:false, report the failure and stop. The viewer address alone cannot authenticate."),
) {
    override val summary = "opens the viewer in the browser again"
}
