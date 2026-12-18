package prevue.application.domain.model

@JvmInline
value class SourceRoot(val location: String)

@JvmInline
value class ResourceRoot(val location: String)

@JvmInline
value class WatchRoot(val location: String)

@JvmInline
value class BuildOutput(val location: String)

data class ModuleNode(
    val path: String, val sourceRoots: List<SourceRoot>, val outputs: List<BuildOutput>, val kotlinModule: String? = null,
    val resRoots: List<ResourceRoot> = emptyList(),
    val kmp: Boolean = false,
)

class ModuleGraph(val home: String, val nodes: List<ModuleNode>) {
    init { require(nodes.any { it.path == home }) { "$home 이 모듈 목록에 없다" } }

    val roots: List<SourceRoot> get() = nodes.flatMap { it.sourceRoots }

    val resRoots: List<ResourceRoot> get() = nodes.flatMap { it.resRoots }

    fun builtBy(outputs: List<BuildOutput>): List<String> =
        nodes.filter { n -> outputs.any { it in n.outputs } }.map { it.path }

    val kmp: Boolean get() = nodes.any { it.kmp }

    fun node(module: String): ModuleNode? = nodes.firstOrNull { it.path == module }

    fun order(module: String): Int = nodes.indexOfFirst { it.path == module }.let { if (it < 0) nodes.size else it }

    companion object {
        fun single(path: String, sourceRoots: List<SourceRoot>, outputs: List<BuildOutput>) = ModuleGraph(path, listOf(ModuleNode(path, sourceRoots, outputs)))
    }
}
