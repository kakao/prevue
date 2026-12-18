package prevue.infrastructure.controller.cli.command

internal enum class Kind { PATH, OUTPUT, TARGET, WORD, TEXT, CHOICE, MINUTES, COUNT, NUMBER, SWITCH, FILES, PAIRS, LANGUAGE }

internal data class Limits(
    val min: Number? = null,
    val max: Number? = null,
    val choices: List<String> = emptyList(),
    val default: Number? = null,
    val unit: String? = null,
)

internal class Arg<T>(val name: String, val kind: Kind, val hint: String, val use: Use, val limits: Limits, private val read: (Any?) -> T?) {
    data class Use(
        val note: String = "",
        val required: Boolean = false,
        val positional: Boolean = false,
        val opposite: String? = null,
        val everyRepository: Boolean = false,
    )

    val flag: String = "--" + name.removeSuffix(if (kind == Kind.PAIRS) "s" else "").replace(Regex("[A-Z]")) { "-" + it.value.lowercase() }

    fun from(body: Map<String, Any?>): T? = read(body[name])
}

internal sealed interface Runs {
    data class Route(val method: String, val path: String) : Runs
    data object Client : Runs
    data object Launcher : Runs
}

internal enum class Section { VIEW, LIVE, SERVER }

internal enum class Pictures { NONE, BOARD, CHANGED, SINGLE, LIVE }

internal data class Tool(
    val description: String,
    val readOnly: Boolean = false,
    val openWorld: Boolean = false,
    val pictures: Pictures = Pictures.NONE,
    val limitSeconds: Int = 120,
    val takesProject: Boolean = true,
    val outcome: Boolean = false,
)

internal data class Item(val args: List<Arg<*>>, val optional: Boolean)

internal class Form(val summary: String, vararg val items: Item)

internal sealed interface Rule {
    val groups: List<List<Arg<*>>>

    data class ExactlyOne(override val groups: List<List<Arg<*>>>) : Rule
    data class AtLeastOne(override val groups: List<List<Arg<*>>>) : Rule
    data class NotBoth(override val groups: List<List<Arg<*>>>) : Rule
    data class OnlyWith(val arg: Arg<*>, val others: List<Arg<*>>) : Rule {
        override val groups = listOf(listOf(arg), others)
    }
}

internal abstract class Command(val name: String, val runs: Runs, val section: Section, val tool: Tool) {
    private val declared = mutableListOf<Arg<*>>()
    val args: List<Arg<*>> get() = declared
    abstract val forms: List<Form>
    open val rules: List<Rule> = emptyList()
    open val insteadOf: Redirect? = null

    data class Redirect(val command: Command, val reason: String)

    private fun <T> declare(arg: Arg<T>): Arg<T> = arg.also { declared += it }

    protected fun text(name: String, kind: Kind, hint: String, use: Arg.Use = Arg.Use()): Arg<String> =
        declare(Arg(name, kind, hint, use, Limits()) { it?.toString() })

    protected fun choice(name: String, choices: List<String>, use: Arg.Use = Arg.Use()): Arg<String> =
        declare(Arg(name, Kind.CHOICE, choices.joinToString("|"), use, Limits(choices = choices)) { it?.toString() })

    protected fun switch(name: String, use: Arg.Use = Arg.Use()): Arg<Boolean> =
        declare(Arg(name, Kind.SWITCH, "", use, Limits()) { it as? Boolean })

    protected fun count(name: String, hint: String, limits: Limits, use: Arg.Use = Arg.Use()): Arg<Number> =
        declare(Arg(name, Kind.COUNT, hint, use, limits) { it as? Number })

    protected fun number(name: String, hint: String, limits: Limits = Limits(), use: Arg.Use = Arg.Use()): Arg<Number> =
        declare(Arg(name, Kind.NUMBER, hint, use, limits) { it as? Number })

    val shared: List<Arg<*>> get() = Shared.args.filter { tool.takesProject || it != Shared.project }

    protected fun files(name: String, hint: String, use: Arg.Use): Arg<List<String>> =
        declare(Arg(name, Kind.FILES, hint, use, Limits()) { given -> (given as? List<*>)?.map { it.toString() } })

    protected fun pairs(name: String, hint: String, use: Arg.Use): Arg<Map<String, String>> =
        declare(Arg(name, Kind.PAIRS, hint, use, Limits()) { given ->
            (given as? Map<*, *>)?.entries?.associate { it.key.toString() to it.value.toString() }
        })
}

internal fun need(vararg args: Arg<*>) = Item(args.toList(), optional = false)

internal fun maybe(vararg args: Arg<*>) = Item(args.toList(), optional = true)

internal fun <T> Map<String, Any?>.given(arg: Arg<T>): T? = arg.from(this)
