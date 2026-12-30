package prevue.infrastructure.controller.agent.command

import prevue.infrastructure.controller.agent.command.Arg.Use

private val waitLimits = Limits(min = 1, max = 110, default = WAIT_SECONDS)
internal val CARD_INDEX = Use("Card index on the board.", required = true)
private const val DETAIL = "Also each card's thumb and tree paths."

internal object Show : Command(
    "show", Runs.Route("POST", "/show"), Section.VIEW,
    Tool(
        "Open every @Preview of a Kotlin file (or one function by FQN) as a viewer tab and answer with the cards; the first " +
            "two images come inline (by FQN, its one image) — see another with card. A file with no @Preview yet can't be " +
            "shown: write the preview first, then show the file — that response is the result. " +
            "After a successful show, do not call open. An absent opened field is normal. " +
            "Call open only for opened:false, a closed browser tab, or a tab that lost authentication. " +
            "The viewer address alone cannot authenticate. Never offer it as a preview link. " +
            "ok means every image was drawn and shows the last save. rendered:false means a card failed. fresh is false when an image is " +
            "from before the last save and null when that can't be told — read message and stale. " +
            "On authenticationFailed, stop and report the local server error. Otherwise read missing and ask for exitCode 3. " + STOPPED,
        pictures = Pictures.BOARD, outcome = true,
    ),
) {
    val target = text(
        "target", Kind.TARGET,
        Use(
            "Absolute path of the Kotlin file, or a preview function FQN — " +
                "package.Function or Function works when one preview has that name; with several the response lists candidates.",
            required = true,
        ),
    )
    val index = count("index", Limits(min = 0), Use("Which card of an FQN that makes several."))
    val params = pairs("params", Use("Preview parameters as key/value."))
    val timeout = count("timeout", waitLimits, Use("Seconds to wait for the board. Default $WAIT_SECONDS."))
    val detail = switch("detail", Use(DETAIL))
    override val summary =
        "opens every @Preview in that file as a viewer tab, draws the whole board, then answers with each card's PNG path"
}

internal object Wait : Command(
    "wait", Runs.Route("POST", "/wait"), Section.VIEW,
    Tool(
        "After saving, wait until the files compile and the board is redrawn, and answer with the cards — one " +
            "redrawn card's image comes inline, see another with card. Judge the edit by this response; " +
            "don't call show again or read status after a sleep. outcome " +
            "CompileFailed: check stale for remedyCall or fix the code. Images predate the save. TimedOut: read message. " +
            "rendered:false: a card failed — read its failure and message. interactive with message: a card is interactive and others " +
            "are still old (fresh:false on those cards) — wait again, or they need the card turned off. " +
            "rendered:true with fresh:null: a save isn't in the images — " +
            "follow stale.resources or stale.expect-actual, waiting again won't clear it.",
        readOnly = true, pictures = Pictures.CHANGED, limitSeconds = 0, outcome = true,
    ),
) {
    val files = files("files", Use("Absolute paths of the files that were saved."))
    val timeout = count("timeout", waitLimits, Use("Seconds to wait. Default $WAIT_SECONDS."))
    val detail = switch("detail", Use(DETAIL))
    override val summary =
        "waits until saved files compile and the board is redrawn — after an edit, get the result with this"
}

internal object Close : Command(
    "close", Runs.Route("POST", "/close"), Section.VIEW, Tool("Close a viewer tab (for an FQN, its file's tab)."),
) {
    val target = text(
        "target", Kind.TARGET,
        Use(
            "Absolute path of the Kotlin file, or an FQN — package.Function or Function works when one preview has that name.",
            required = true,
        ),
    )
    override val summary = "closes a viewer tab"
}

internal object Previews : Command(
    "previews", Runs.Route("POST", "/previews"), Section.VIEW,
    Tool(
        "List a file's @Previews, or with of the @Preview functions that call a composable directly — show one of " +
            "them by FQN without asking. When definitions has several entries, let the person choose.",
        readOnly = true,
    ),
) {
    val file = text("file", Kind.PATH, Use(ABSOLUTE))
    val of = text("of", Kind.WORD, Use("Composable name."))
    override val summary = "lists a file's @Previews or, with of, the previews that call a composable directly"
    override val rules = listOf(Rule.AtLeastOne(listOf(listOf(file), listOf(of))))
}

internal object Board : Command(
    "board", Runs.Route("GET", "/board"), Section.VIEW,
    Tool(
        "The board: each card's generation, PNG path, and whether its image was drawn (rendered) and is current (fresh). " +
            "ok is only that the board was read.",
        readOnly = true, draws = true,
    ),
) {
    override val summary = "each card's generation, rendered, fresh and PNG"
}

internal object Card : Command(
    "card", Runs.Route("POST", "/card"), Section.VIEW,
    Tool(
        "Draw one card of the board — also how to see a card show or wait left out; force redraws a card already drawn. " +
            "Its image comes inline. exitCode 1 with rendered:true means the image isn't known to be current — read fresh and stale.",
        pictures = Pictures.SINGLE, outcome = true,
    ),
) {
    val index = count("index", Limits(min = 0), CARD_INDEX)
    val force = switch("force")
    override val summary = "draws just one card of the board — force redraws a card already drawn"
}

internal object Reload : Command(
    "reload", Runs.Route("POST", "/reload"), Section.VIEW,
    Tool("Recompile and redraw when the watcher missed a save — only when wait's TIMEOUT says so.", outcome = true, draws = true),
) {
    val files = files("files")
    override val summary = "recompiles and redraws when the watcher missed a save"
}

internal object Render : Command(
    "render", Runs.Route("POST", "/render"), Section.VIEW,
    Tool(
        "Redraw the interactive card (the one focus turned on); fresh uses a new task, at is the animation frame at that many ms. " +
            "To redraw one card of the board, use card with force instead. Its image comes inline. " +
            "exitCode 1 with rendered:true means the image isn't known to be current — read stale.",
        pictures = Pictures.LIVE, outcome = true,
    ),
) {
    val fresh = switch("fresh")
    val at = count("at", Limits(min = 0))
    override val summary = "redraws the current preview (status's preview). at is the animation frame at that time"
}
