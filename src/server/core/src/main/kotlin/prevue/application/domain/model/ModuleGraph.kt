package prevue.application.domain.model

import java.io.File

data class ModuleNode(
    val path: String, val sourceRoots: List<File>, val outputs: List<File>, val kotlinModule: String? = null,
    val resRoots: List<File> = emptyList(),
    val kmp: Boolean = false,
)

class ModuleGraph(val home: String, nodes: List<ModuleNode>) {
    val nodes: List<ModuleNode> = nodes.map {
        it.copy(sourceRoots = it.sourceRoots.map(File::getCanonicalFile), resRoots = it.resRoots.map(File::getCanonicalFile))
    }

    init { require(nodes.any { it.path == home }) { "$home 이 모듈 목록에 없다" } }

    val roots: List<File> get() = nodes.flatMap { it.sourceRoots }

    val resRoots: List<File> get() = nodes.flatMap { it.resRoots }

    fun ownerOf(f: File): String = rootOf(f)?.first?.path ?: home

    fun contains(f: File): Boolean = rootOf(f) != null

    fun builtBy(outputs: List<File>): List<String> =
        nodes.filter { n -> outputs.any { it in n.outputs } }.map { it.path }

    val kmp: Boolean get() = nodes.any { it.kmp }

    fun sourceSetOf(f: File): String? {
        val (node, root) = rootOf(f) ?: return null
        if (!node.kmp || root.name !in STANDARD_SOURCE_DIRS || root.parentFile?.parentFile?.name != "src") return null
        return root.parentFile.name
    }

    private fun rootOf(f: File): Pair<ModuleNode, File>? = nodes.firstNotNullOfOrNull { n ->
        n.sourceRoots.firstOrNull { f.isUnder(it) }?.let { n to it }
    }

    fun node(module: String): ModuleNode? = nodes.firstOrNull { it.path == module }

    fun order(module: String): Int = nodes.indexOfFirst { it.path == module }.let { if (it < 0) nodes.size else it }

    companion object {
        private val STANDARD_SOURCE_DIRS = setOf("kotlin", "java")

        fun single(path: String, sourceRoots: List<File>, outputs: List<File>) = ModuleGraph(path, listOf(ModuleNode(path, sourceRoots, outputs)))
    }
}
