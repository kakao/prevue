package prevue.infrastructure.controller.agent.command

import prevue.infrastructure.controller.agent.command.Arg.Use

internal object Doctor : Command(
    "doctor", Runs.Launcher, Section.SERVER,
    Tool("What is missing to draw this file (missing) and what to do next. $STOPPED", readOnly = true, takesProject = false),
) {
    val file = text("file", Kind.PATH, Use(ABSOLUTE, required = true))
    override val summary = "checks what is missing and returns nextCall and thenCall when needed"
}

internal object Start : Command(
    "start", Runs.Launcher, Section.SERVER,
    Tool(
        "Start the server. Don't assemble it — call it only from a nextCall.",
        pictures = Pictures.BOARD, limitSeconds = 300, takesProject = false,
    ),
) {
    val classpath = text("classpath", Kind.PATH, Use(ABSOLUTE, required = true))
    val resourcesFrom = text("resourcesFrom", Kind.PATH, Use(ABSOLUTE))
    val show = text("show", Kind.TARGET)
    val watch = files("watch", Use("Directories to watch besides the repository's own sources."))
    val noWatch = switch("noWatch")
    val idle = text("idle", Kind.MINUTES)
    val noOpen = switch("noOpen")
    override val summary = "starts the server — show starts it itself; use start only as provided by nextCall"
}

internal object Setup : Command(
    "setup", Runs.Launcher, Section.SERVER,
    Tool(
        "Download the toolchain (external network) in the background — answers Started right away. Needs the person's " +
            "approval — ask with the ask of a doctor or show response first. Then call the thenCall of that response.",
        openWorld = true, takesProject = false, outcome = true,
    ),
) {
    val offline = switch("offline")
    val background = switch("background")
    override val summary = "downloads the toolchain. Needs the user's approval. Answers Started in the background."
}

internal object Warmup : Command(
    "warmup", Runs.Launcher, Section.SERVER,
    Tool(
        "Run Gradle once in the target repository for a module's classpath dump, in the background — answers Started " +
            "right away and show waits for it. Needs the person's approval — ask with the ask of a doctor or show response first; " +
            "when that response asks nothing (only the resources changed and the build settings are already read), call it as is. " +
            STOPPED,
        openWorld = true, outcome = true,
    ),
) {
    val file = text("file", Kind.PATH, Use(ABSOLUTE))
    val target = text("target", Kind.TARGET, Use("Preview function name the following show opens instead of the whole file. Given by a nextCall."))
    val variant = text("variant", Kind.WORD)
    val resourcesFrom = text("resourcesFrom", Kind.WORD)
    val module = text("module", Kind.WORD)
    val out = text("out", Kind.OUTPUT, Use(ABSOLUTE))
    val show = switch("show")
    val noOpen = switch("noOpen")
    val background = switch("background")
    override val summary =
        "takes the target repository's classpath dump (Gradle once). Needs the user's approval. Answers Started in the background."
}

internal object Status : Command(
    "status", Runs.Route("GET", "/status"), Section.SERVER,
    Tool("The server's state — module, board, tabs, last render, stale (reason and remedy), viewer. " +
        "busy: true means it answered while compiling or drawing, so the image may be one step behind — call again shortly.", readOnly = true),
) {
    override val summary = "the server's state — module, board, tabs, last render, stale and the viewer address"
}

internal object Log : Command(
    "log", Runs.Launcher, Section.SERVER, Tool("The end of the server log.", readOnly = true),
) {
    val lines = count("lines", Limits(min = 1, max = 2000))
    override val summary = "the end of the server log"
}

internal object Paths : Command(
    "paths", Runs.Launcher, Section.SERVER,
    Tool(
        "Where the toolchain, dumps and outputs are, how much space they use, and which old library copies can be deleted.",
        readOnly = true, takesProject = false,
    ),
) {
    override val summary = "where the toolchain, dumps and outputs are, and how much space they use"
}

internal object Stop : Command(
    "stop", Runs.Launcher, Section.SERVER,
    Tool(
        "Stop servers — of this repository, or mine (this install's) or all. " +
            "Don't restart by hand unless stale's remedy says so.",
    ),
) {
    val mine = switch("mine", Use(everyRepository = true))
    val all = switch("all", Use(everyRepository = true))
    override val summary = "stops this repository's servers · mine every one this install started · all every running one"
    override val rules = listOf(Rule.NotBoth(listOf(listOf(mine), listOf(all))))
}
