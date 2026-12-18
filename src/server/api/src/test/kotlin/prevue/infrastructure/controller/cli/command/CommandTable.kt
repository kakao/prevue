package prevue.infrastructure.controller.cli.command

import prevue.infrastructure.controller.cli.verdict.Outcome
import prevue.infrastructure.controller.cli.verdict.Verdict
import prevue.infrastructure.json.Json

internal object CommandTable {
    fun json(commands: List<Command>): String = pretty(
        mapOf(
            "shared" to Shared.args.map(::arg),
            "answer" to mapOf("head" to Verdict.HEAD, "outcomes" to Outcome.entries.map { it.name }),
            "commands" to commands.map(::command),
        ), "",
    ) + "\n"

    private fun command(command: Command): Map<String, Any?> = mapOf(
        "name" to command.name,
        "runs" to when (command.runs) {
            is Runs.Route -> "server"
            Runs.Client -> "client"
            Runs.Launcher -> "launcher"
        },
        "route" to (command.runs as? Runs.Route)?.let { mapOf("method" to it.method, "path" to it.path) },
        "description" to command.tool.description,
        "readOnly" to command.tool.readOnly,
        "openWorld" to command.tool.openWorld,
        "pictures" to command.tool.pictures.name.lowercase(),
        "limitSeconds" to command.tool.limitSeconds,
        "takesProject" to command.tool.takesProject,
        "outcome" to command.tool.outcome,
        "insteadOf" to command.insteadOf?.let { mapOf("command" to it.command.name, "reason" to it.reason) },
        "usage" to command.forms.map { usage(command, it) },
        "args" to command.args.map(::arg),
        "rules" to command.rules.map(::rule),
    )

    private fun arg(arg: Arg<*>): Map<String, Any?> = mapOf(
        "name" to arg.name,
        "kind" to arg.kind.name.lowercase(),
        "flag" to arg.flag.takeUnless { arg.use.positional },
        "required" to arg.use.required,
        "note" to arg.use.note.ifEmpty { null },
        "opposite" to arg.use.opposite,
        "everyRepository" to arg.use.everyRepository.takeIf { it },
        "min" to arg.limits.min,
        "max" to arg.limits.max,
        "choices" to arg.limits.choices.ifEmpty { null },
        "default" to arg.limits.default,
        "unit" to arg.limits.unit,
    ).filterValues { it != null }

    private fun rule(rule: Rule): Map<String, Any?> = mapOf(
        "rule" to when (rule) {
            is Rule.ExactlyOne -> "exactlyOne"
            is Rule.AtLeastOne -> "atLeastOne"
            is Rule.NotBoth -> "notBoth"
            is Rule.OnlyWith -> "onlyWith"
        },
        "of" to rule.groups.map { group -> group.map { it.name } },
    )

    fun help(command: Command, body: String): String = command.forms.joinToString("\n") { usage(command, it) } + "\n\n" + body

    fun usage(command: Command, form: Form): String = 
        (listOf("prevue", command.name) + (form.items.toList() + command.shared.filter { it == Shared.project }.map { maybe(it) }).map(::shown)).joinToString(" ")

    private fun shown(item: Item): String {
        val words = item.args.joinToString("|", transform = ::word)
        return (if (item.optional) "[$words]" else words) + if (item.args.any { !it.use.positional && it.kind in REPEATED }) "..." else ""
    }

    private fun word(arg: Arg<*>): String = when {
        arg.use.positional -> arg.hint
        arg.kind == Kind.SWITCH -> arg.flag
        else -> "${arg.flag} ${arg.hint}"
    }

    fun index(commands: List<Command>, body: String): String = Section.entries.fold(body) { text, section ->
        text.replace("{${section.name.lowercase()}}", commands.filter { it.section == section }.flatMap(::rows).joinToString("\n"))
    }

    private fun rows(command: Command): List<String> = command.forms.filter { it.summary.isNotEmpty() }.map { form ->
        val label = label(command, form)
        "  " + label.padEnd(LABEL) + (if (label.length >= LABEL) " " else "") + form.summary.replace("\n", "\n" + " ".repeat(LABEL + 2))
    }

    private fun label(command: Command, form: Form): String {
        val needed = form.items.filterNot { it.optional }.fold(command.name) { line, item -> line + " " + shown(item) }
        return form.items.filter { it.optional }.fold(needed to true) { (line, open), item ->
            val longer = line + " " + shown(item)
            if (open && longer.length < LABEL) longer to true else line to false
        }.first
    }

    private fun pretty(value: Any?, indent: String): String = when (value) {
        is Map<*, *> if value.isNotEmpty() ->
            value.entries.joinToString(",\n", "{\n", "\n$indent}") { (key, item) -> "$indent  ${Json.str(key)}: ${pretty(item, "$indent  ")}" }
        is List<*> if value.any { it is Map<*, *> } -> value.joinToString(",\n", "[\n", "\n$indent]") { "$indent  ${pretty(it, "$indent  ")}" }
        else -> Json.str(value)
    }

    private const val LABEL = 27
    private val REPEATED = setOf(Kind.PAIRS, Kind.FILES)
}
