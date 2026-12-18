package prevue.infrastructure.controller.cli.command

import prevue.infrastructure.controller.cli.command.Arg.Use

internal object Doctor : Command(
    "doctor", Runs.Launcher, Section.SERVER,
    Tool("What is missing to draw this file (missing) and what to do next. $STOPPED", readOnly = true, takesProject = false),
) {
    val file = text("file", Kind.PATH, "<file>", Use(ABSOLUTE, required = true, positional = true))
    override val forms = listOf(
        Form(
            "what is missing among toolchain, dump and server (missing) and the next command (next)\n" +
                "next · then begin with the prevue that answered — plain prevue when it is the one on PATH, otherwise its full path",
            need(file),
        ),
    )
}

internal object Start : Command(
    "start", Runs.Launcher, Section.SERVER,
    Tool(
        "Start the server. Don't assemble it — call it only from a nextCall.",
        pictures = Pictures.BOARD, limitSeconds = 300, takesProject = false,
    ),
) {
    val classpath = text("classpath", Kind.PATH, "<dump json>", Use(ABSOLUTE, required = true))
    val resourcesFrom = text("resourcesFrom", Kind.PATH, "<provider dump json>", Use(ABSOLUTE))
    val show = text("show", Kind.TARGET, "<file|FQN>[#index]")
    val watch = files("watch", "<directory>", Use("Directories to watch besides the repository's own sources."))
    val noWatch = switch("noWatch")
    val idle = text("idle", Kind.MINUTES, "<minutes>")
    val noOpen = switch("noOpen")
    override val forms = listOf(
        Form(
            "starts the server — show starts it itself; run start only when a next carries it as is",
            need(classpath), maybe(resourcesFrom), maybe(show), maybe(watch), maybe(noWatch), maybe(idle), maybe(noOpen),
        ),
    )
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
    override val forms = listOf(
        Form(
            "downloads the toolchain. Needs the user's approval.\n" +
                "--background answers Started right away; show waits for it",
            maybe(offline), maybe(background),
        ),
    )
    override val insteadOf get() = Redirect(Warmup, "setup only downloads the toolchain — the dump is warmup")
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
    val file = text("file", Kind.PATH, "<file>", Use(ABSOLUTE, positional = true))
    val variant = text("variant", Kind.WORD, "V")
    val resourcesFrom = text("resourcesFrom", Kind.WORD, ":m")
    val module = text("module", Kind.WORD, ":m")
    val out = text("out", Kind.OUTPUT, "<dump json>", Use(ABSOLUTE))
    val show = switch("show")
    val noOpen = switch("noOpen")
    val background = switch("background")
    override val forms = listOf(
        Form(
            "takes the target repository's classpath dump (Gradle once). Needs the user's approval.\n" +
                "--background answers Started right away; show waits for it",
            need(file), maybe(variant), maybe(resourcesFrom), maybe(module), maybe(out),
            maybe(background), maybe(show), maybe(noOpen),
        ),
    )
}

internal object Status : Command(
    "status", Runs.Route("GET", "/status"), Section.SERVER,
    Tool("The server's state — module, board, tabs, last render, stale (reason and remedy), viewer.", readOnly = true),
) {
    override val forms = listOf(Form("the server's state — module, board, tabs, last render, stale and the viewer address"))
}

internal object Log : Command(
    "log", Runs.Launcher, Section.SERVER, Tool("The end of the server log.", readOnly = true),
) {
    val lines = count("lines", "lines", Limits(min = 1, max = 2000), Use(positional = true))
    override val forms = listOf(Form("the end of the server log", maybe(lines)))
}

internal object Paths : Command(
    "paths", Runs.Launcher, Section.SERVER,
    Tool(
        "Where the toolchain, dumps and outputs are, how much space they use, and which old library copies can be deleted.",
        readOnly = true, takesProject = false,
    ),
) {
    override val forms = listOf(Form("where the toolchain, dumps and outputs are, and how much space they use"))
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
    override val forms = listOf(
        Form("stops this repository's servers · --mine every one this install started · --all every running one", maybe(mine, all)),
    )
    override val rules = listOf(Rule.NotBoth(listOf(listOf(mine), listOf(all))))
}
