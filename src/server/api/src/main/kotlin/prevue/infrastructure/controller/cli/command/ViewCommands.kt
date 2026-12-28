package prevue.infrastructure.controller.cli.command

import prevue.infrastructure.controller.cli.command.Arg.Use

private val waitLimits = Limits(min = 1, max = 110, default = WAIT_SECONDS, unit = "s")
internal val CARD_INDEX = Use("Card index on the board.", required = true, positional = true)
private const val DETAIL = "Also each card's thumb and tree paths."

internal object Show : Command(
    "show", Runs.Route("POST", "/show"), Section.VIEW,
    Tool(
        "Open every @Preview of a Kotlin file (or one function by FQN) as a viewer tab and answer with the cards; the first " +
            "two images come inline (by FQN, its one image) — see another with card. A file with no @Preview yet can't be " +
            "shown: write the preview first, then show the file — that response is the result. " +
            "Use open to launch the viewer. The viewer address alone cannot authenticate. " +
            "complete:false means some cards are still images from before the last save. " +
            "On authenticationFailed, stop and report the local server error. Otherwise read missing and ask for exitCode 3. " + STOPPED,
        pictures = Pictures.BOARD, outcome = true,
    ),
) {
    val target = text(
        "target", Kind.TARGET, "<file|FQN>",
        Use(
            "Absolute path of the Kotlin file, or a preview function FQN — " +
                "package.Function or Function works when one preview has that name; with several the response lists candidates.",
            required = true,
            positional = true,
        ),
    )
    val index = count("index", "N", Limits(min = 0), Use("Which card of an FQN that makes several."))
    val params = pairs("params", "k=v", Use("Preview parameters as key/value."))
    val timeout = count("timeout", "<seconds>", waitLimits, Use("Seconds to wait for the board. Default $WAIT_SECONDS."))
    val detail = switch("detail", Use(DETAIL))
    override val forms = listOf(
        Form(
            "opens every @Preview in that file as a viewer tab, draws the whole board, then answers with each card's PNG path",
            need(target), maybe(index), maybe(params), maybe(timeout), maybe(detail), maybe(Shared.lang),
        ),
    )
}

internal object Wait : Command(
    "wait", Runs.Route("POST", "/wait"), Section.VIEW,
    Tool(
        "After saving, wait until the files compile and the board is redrawn, and answer with the cards — one " +
            "redrawn card's image comes inline, see another with card. Judge the edit by this response; " +
            "don't call show again or read status after a sleep. outcome " +
            "CompileFailed: check stale for remedyCall or fix the code. Images predate the save. TimedOut: read message. complete:false: a card is " +
            "interactive and others are still old — call wait again a little later. stale on a card means it isn't the current code.",
        readOnly = true, pictures = Pictures.CHANGED, limitSeconds = 0, outcome = true,
    ),
) {
    val files = files("files", "file...", Use("Absolute paths of the files that were saved.", positional = true))
    val timeout = count("timeout", "<seconds>", waitLimits, Use("Seconds to wait. Default $WAIT_SECONDS."))
    val detail = switch("detail", Use(DETAIL))
    override val forms = listOf(
        Form(
            "waits until saved files compile and the board is redrawn — after an edit, get the result with this",
            maybe(files), maybe(timeout), maybe(detail),
        ),
    )
}

internal object Close : Command(
    "close", Runs.Route("POST", "/close"), Section.VIEW, Tool("Close a viewer tab (for an FQN, its file's tab)."),
) {
    val target = text(
        "target", Kind.TARGET, "<file|FQN>",
        Use(
            "Absolute path of the Kotlin file, or an FQN — package.Function or Function works when one preview has that name.",
            required = true,
            positional = true,
        ),
    )
    override val forms = listOf(Form("closes a viewer tab", need(target)))
}

internal object Previews : Command(
    "previews", Runs.Route("POST", "/previews"), Section.VIEW,
    Tool(
        "List a file's @Previews, or with of the @Preview functions that call a composable directly — show one of " +
            "them by FQN without asking. When definitions has several entries, let the person choose.",
        readOnly = true,
    ),
) {
    val file = text("file", Kind.PATH, "<file>", Use(ABSOLUTE, positional = true))
    val of = text("of", Kind.WORD, "<composable>", Use("Composable name."))
    override val forms = listOf(
        Form("lists a file's @Previews or, with of, the previews that call a composable directly", need(file)),
        Form("", need(of), maybe(file)),
    )
    override val rules = listOf(Rule.AtLeastOne(listOf(listOf(file), listOf(of))))
}

internal object Board : Command(
    "board", Runs.Route("GET", "/board"), Section.VIEW,
    Tool("The board: each card's generation, success, staleness and PNG path.", readOnly = true),
) {
    override val forms = listOf(Form("each card's generation, success and PNG"))
}

internal object Card : Command(
    "card", Runs.Route("POST", "/card"), Section.VIEW,
    Tool(
        "Draw one card of the board — also how to see a card show or wait left out; force redraws a card already drawn. " +
            "Its image comes inline.",
        pictures = Pictures.SINGLE, outcome = true,
    ),
) {
    val index = count("index", "<index>", Limits(min = 0), CARD_INDEX)
    val force = switch("force")
    override val forms = listOf(
        Form("draws just one card of the board — force redraws a card already drawn", need(index), maybe(force)),
    )
}

internal object Reload : Command(
    "reload", Runs.Route("POST", "/reload"), Section.VIEW,
    Tool("Recompile and redraw when the watcher missed a save — only when wait's TIMEOUT says so.", outcome = true),
) {
    val files = files("files", "file...", Use(positional = true))
    override val forms = listOf(Form("recompiles and redraws when the watcher missed a save", maybe(files)))
}

internal object Render : Command(
    "render", Runs.Route("POST", "/render"), Section.VIEW,
    Tool(
        "Redraw the interactive card (the one focus turned on); fresh uses a new task, at is the animation frame at that many ms. " +
            "To redraw one card of the board, use card with force instead. Its image comes inline.",
        pictures = Pictures.LIVE, outcome = true,
    ),
) {
    val fresh = switch("fresh")
    val at = count("at", "<ms>", Limits(min = 0, unit = "ms"))
    override val forms = listOf(
        Form(
            "redraws the current preview (status's preview). at is the animation frame at that time",
            maybe(fresh), maybe(at),
        ),
    )
}
