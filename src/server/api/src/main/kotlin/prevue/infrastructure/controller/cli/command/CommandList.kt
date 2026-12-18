package prevue.infrastructure.controller.cli.command

internal object Shared {
    val lang = Arg(
        "lang", Kind.LANGUAGE, "<code>", Arg.Use("Viewer language — the conversation's language (ko, en, …)."), Limits(),
    ) { it?.toString() }
    val project = Arg(
        "project", Kind.PATH, "<directory>",
        Arg.Use("Absolute path of the repository folder. Needed when no other argument is a file."), Limits(),
    ) { it?.toString() }
    val args: List<Arg<*>> = listOf(lang, project)
}

internal const val ABSOLUTE = "Absolute path."
internal const val LINE_TARGET = "<file>:<line>[#N] — the node that line drew."
internal const val STOPPED = "If the response has nextCall, call that tool with its arguments as is — unless it has choose: then ask the person " +
    "(ask · options), set that argument to their pick, and call. If it also has thenCall, call that once nextCall is done. " +
    "Pass ask and tell to the person in their language."
internal const val WAIT_SECONDS = 50

internal val COMMANDS: List<Command> = listOf(
    Show, Wait, Close, Previews, Board, Card, Reload, Render,
    Selection, Focus, Touch, Scroll, Type, Open,
    Doctor, Start, Setup, Warmup, Status, Log, Paths, Stop,
)
