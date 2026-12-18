package prevue.infrastructure.source

import java.io.File
import prevue.application.domain.model.ModuleGraph
import prevue.application.domain.model.ModuleNode
import prevue.application.domain.model.ResourceRoot
import prevue.application.domain.model.SourceRoot
import prevue.application.domain.model.WatchRoot

internal fun File.isUnder(root: File): Boolean = path.startsWith(root.path + File.separator)

internal fun File.sourceRoot() = SourceRoot(canonicalPath)

internal fun File.resourceRoot() = ResourceRoot(canonicalPath)

internal fun File.watchRoot() = WatchRoot(canonicalPath)

internal fun ModuleGraph.ownerOf(file: File): String = rootOf(file)?.first?.path ?: home

internal fun ModuleGraph.contains(file: File): Boolean = rootOf(file) != null

internal fun ModuleGraph.sourceSetOf(file: File): String? {
    val (node, root) = rootOf(file) ?: return null
    if (!node.kmp || root.name !in setOf("kotlin", "java") || root.parentFile?.parentFile?.name != "src") return null
    return root.parentFile.name
}

private fun ModuleGraph.rootOf(file: File): Pair<ModuleNode, File>? = nodes.firstNotNullOfOrNull { node ->
    node.sourceRoots.asSequence().map { File(it.location) }.firstOrNull { file.isUnder(it) }?.let { node to it }
}
