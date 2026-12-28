package prevue.infrastructure.controller.cli.command

import prevue.infrastructure.controller.cli.command.Arg.Use

internal object Selection : Command(
    "selection", Runs.Route("GET", "/selection"), Section.LIVE,
    Tool(
        "Where the person last pointed in the viewer — file:line and ancestor chain. Read it when they say \"this\" or " +
            "\"here\". exitCode 1 means nothing was pointed at: ask them to point, don't guess.",
        readOnly = true,
    ),
) {
    val ref = switch("ref")
    override val forms = listOf(Form("where the person last pointed in the viewer — file:line and ancestor chain", maybe(ref)))
}

internal object Focus : Command(
    "focus", Runs.Route("POST", "/focus"), Section.LIVE,
    Tool(
        "Turn a card interactive (on) or back to the board (off), or change its size · device · orientation · system UI. " +
            "The person may be using it — think before turning it off. Its image comes inline.",
        pictures = Pictures.LIVE,
    ),
) {
    val index = count("index", "<index>", Limits(min = 0), CARD_INDEX)
    val on = switch("on", Use(opposite = "off"))
    val off = switch("off", Use(opposite = "on"))
    val size = text("size", Kind.WORD, "original|<W>x<H>|<status size.key>")
    val device = text("device", Kind.WORD, "<device>")
    val folded = switch("folded")
    val orientation = choice("orientation", listOf("portrait", "landscape-left", "landscape-right"))
    val systemUi = choice("systemUi", listOf("annotated", "on", "off"))
    val edgeToEdge = choice("edgeToEdge", listOf("auto", "on"))
    override val forms = listOf(
        Form(
            "turns a card interactive on and off · --size / --device change that card's screen size · " +
                "--orientation selects the device's direction; --system-ui toggles bars for non-device sizes; " +
                "--edge-to-edge on models apps that opt in",
            need(index), need(on, off),
        ),
        Form("", need(index), need(size)),
        Form("", need(index), need(device), maybe(folded), maybe(orientation)),
        Form("", need(index), need(systemUi)),
        Form("", need(index), need(edgeToEdge)),
    )
    override val rules = listOf(Rule.NotBoth(listOf(listOf(on), listOf(off))))
}

internal object Touch : Command(
    "touch", Runs.Route("POST", "/touch"), Section.LIVE,
    Tool(
        "Touch the interactive card — at presses the node of a line, or x · y in PNG pixels (with thumb, read from the inline " +
            "image; the settled response's point is the PNG pixel pressed). The settled image comes inline; " +
            "settled:false means it didn't stop in 3 seconds. need:\"choose\" means that line has several nodes — call again " +
            "with a matches entry's at. exitCode 1 with at means it isn't on screen: scroll first.",
        pictures = Pictures.LIVE,
    ),
) {
    val at = text("at", Kind.WORD, "<file>:<line>[#N]", Use(LINE_TARGET))
    val x = number("x", "<x>", use = Use(positional = true))
    val y = number("y", "<y>", use = Use(positional = true))
    val thumb = switch("thumb", Use("x · y are read from the inline image."))
    val action = choice("action", listOf("tap", "press", "drag", "release", "long"), Use(positional = true))
    val noSettle = switch("noSettle")
    override val forms = listOf(
        Form(
            "presses the node of that line on the interactive card (touch <x> <y> takes PNG pixel coordinates) · long is a long press",
            need(at), maybe(action), maybe(noSettle),
        ),
        Form("", need(x), need(y), maybe(action), maybe(thumb), maybe(noSettle)),
    )
    override val rules = listOf(
        Rule.ExactlyOne(listOf(listOf(at), listOf(x, y))),
        Rule.OnlyWith(thumb, listOf(x, y)),
    )
}

internal object Scroll : Command(
    "scroll", Runs.Route("POST", "/scroll"), Section.LIVE,
    Tool(
        "Scroll the interactive card by screens (default 1, negative is up · left). until stops when that target is fully " +
            "visible. The settled image comes inline; settled:false means it didn't stop in 3 seconds.",
        pictures = Pictures.LIVE,
    ),
) {
    val amount = number("amount", "<amount>", Limits(min = -10, max = 10), Use(positional = true))
    val horizontal = switch("horizontal")
    val at = text("at", Kind.WORD, "<file>:<line>[#N]", Use(LINE_TARGET))
    val until = text("until", Kind.TEXT, "<target>", Use("<file>:<line>[#N], or text to find."))
    override val forms = listOf(
        Form(
            "scrolls by that many screens with the wheel · --horizontal sideways · --at the container to scroll · " +
                "--until stops when the target is fully visible",
            maybe(amount), maybe(horizontal), maybe(at), maybe(until),
        ),
    )
}

internal object Type : Command(
    "type", Runs.Route("POST", "/type"), Section.LIVE,
    Tool(
        "Type into the focused text field of the interactive card — touch the field first. The settled image comes inline.",
        pictures = Pictures.LIVE,
    ),
) {
    val text = text("text", Kind.TEXT, "\"<text>\"", Use(required = true, positional = true))
    override val forms = listOf(Form("types into the focused text field — press the field with touch --at first", need(text)))
}

internal object Open : Command(
    "open", Runs.Client, Section.LIVE,
    Tool("Open the viewer in the browser again. If opened:false, run prevue open outside the sandbox. The viewer address alone cannot authenticate."),
) {
    override val forms = listOf(Form("opens the viewer in the browser again", maybe(Shared.lang)))
}
