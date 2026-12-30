package prevue.infrastructure.controller.agent.command

import prevue.infrastructure.controller.agent.verdict.Outcome
import prevue.infrastructure.controller.agent.verdict.Verdict
import prevue.infrastructure.json.Json

internal object CommandTable {
    fun json(commands: List<Command>): String = pretty(
        mapOf(
            "shared" to Shared.args.map(::arg),
            "answer" to mapOf("head" to Verdict.HEAD, "image" to Verdict.IMAGE, "outcomes" to Outcome.entries.map { it.name }),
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
        "draws" to command.tool.draws,
        "args" to command.args.map(::arg),
        "rules" to command.rules.map(::rule),
    )

    private fun arg(arg: Arg<*>): Map<String, Any?> = mapOf(
        "name" to arg.name,
        "kind" to arg.kind.name.lowercase(),
        "required" to arg.use.required,
        "note" to arg.use.note.ifEmpty { null },
        "opposite" to arg.use.opposite,
        "everyRepository" to arg.use.everyRepository.takeIf { it },
        "min" to arg.limits.min,
        "max" to arg.limits.max,
        "choices" to arg.limits.choices.ifEmpty { null },
        "default" to arg.limits.default,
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

    fun index(commands: List<Command>, body: String): String = Section.entries.fold(body) { text, section ->
        text.replace("{${section.name.lowercase()}}", commands.filter { it.section == section }.joinToString("\n") { row(it) })
    }

    private fun row(command: Command): String = "  " + command.name.padEnd(LABEL) + command.summary

    private fun pretty(value: Any?, indent: String): String = when (value) {
        is Map<*, *> if value.isNotEmpty() ->
            value.entries.joinToString(",\n", "{\n", "\n$indent}") { (key, item) -> "$indent  ${Json.str(key)}: ${pretty(item, "$indent  ")}" }
        is List<*> if value.any { it is Map<*, *> } -> value.joinToString(",\n", "[\n", "\n$indent]") { "$indent  ${pretty(it, "$indent  ")}" }
        else -> Json.str(value)
    }

    private const val LABEL = 12
}
