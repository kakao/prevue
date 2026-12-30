package prevue.infrastructure.controller.agent.command

internal enum class Kind { PATH, OUTPUT, TARGET, WORD, TEXT, CHOICE, MINUTES, COUNT, NUMBER, SWITCH, FILES, PAIRS, LANGUAGE }

internal data class Limits(
    val min: Number? = null,
    val max: Number? = null,
    val choices: List<String> = emptyList(),
    val default: Number? = null,
)

internal class Arg<T>(val name: String, val kind: Kind, val use: Use, val limits: Limits, private val read: (Any?) -> T?) {
    data class Use(
        val note: String = "",
        val required: Boolean = false,
        val opposite: String? = null,
        val everyRepository: Boolean = false,
    )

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
    val draws: Boolean = pictures != Pictures.NONE,
)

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
    abstract val summary: String
    open val rules: List<Rule> = emptyList()

    private fun <T> declare(arg: Arg<T>): Arg<T> = arg.also { declared += it }

    protected fun text(name: String, kind: Kind, use: Arg.Use = Arg.Use()): Arg<String> =
        declare(Arg(name, kind, use, Limits()) { it?.toString() })

    protected fun choice(name: String, choices: List<String>, use: Arg.Use = Arg.Use()): Arg<String> =
        declare(Arg(name, Kind.CHOICE, use, Limits(choices = choices)) { it?.toString() })

    protected fun switch(name: String, use: Arg.Use = Arg.Use()): Arg<Boolean> =
        declare(Arg(name, Kind.SWITCH, use, Limits()) { it as? Boolean })

    protected fun count(name: String, limits: Limits, use: Arg.Use = Arg.Use()): Arg<Number> =
        declare(Arg(name, Kind.COUNT, use, limits) { it as? Number })

    protected fun number(name: String, limits: Limits = Limits(), use: Arg.Use = Arg.Use()): Arg<Number> =
        declare(Arg(name, Kind.NUMBER, use, limits) { it as? Number })

    protected fun files(name: String, use: Arg.Use = Arg.Use()): Arg<List<String>> =
        declare(Arg(name, Kind.FILES, use, Limits()) { given -> (given as? List<*>)?.map { it.toString() } })

    protected fun pairs(name: String, use: Arg.Use): Arg<Map<String, String>> =
        declare(Arg(name, Kind.PAIRS, use, Limits()) { given ->
            (given as? Map<*, *>)?.entries?.associate { it.key.toString() to it.value.toString() }
        })
}

internal fun <T> Map<String, Any?>.given(arg: Arg<T>): T? = arg.from(this)
