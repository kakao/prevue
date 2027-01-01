package prevue.outbound.source

import java.io.File
import prevue.domain.model.ModuleGraph
import prevue.domain.model.ResourceFile
import prevue.domain.model.ResourceId
import prevue.domain.model.SourceId

internal class ValueDirs(graph: ModuleGraph) {
    private val roots = graph.resRoots.map { File(it.location) }.distinct()

    private fun folders() = roots.flatMap { root ->
        root.listFiles { folder -> folder.isDirectory && folder.name.startsWith("values") }.orEmpty().sortedBy { it.name }
    }

    private val byTarget = folders().groupBy { it.canonicalFile }
    val watched: List<File> get() = byTarget.keys.toList()

    fun files(): List<ResourceFile> = folders().flatMap { dir ->
        dir.listFiles { it.isFile && it.isXml() }.orEmpty().sortedBy { it.name }.map { resource(it, null) }
    }.distinctBy { it.id }

    fun resources(path: String, observed: SourceId?): List<ResourceFile> {
        val file = File(path).absoluteFile
        if (!file.isXml()) return emptyList()
        val parent = file.parentFile.canonicalFile
        val dirs = byTarget[parent] ?: folders().filter { it.canonicalFile == parent }
        return dirs.map { resource(File(it, file.name), observed) }.distinctBy { it.id }
    }

    private fun File.isXml() = extension == "xml"

    private fun resource(file: File, observed: SourceId?): ResourceFile {
        val id = ResourceId(observed?.location ?: file.canonicalPath, file.parentFile.name)
        return ResourceFile(id, file.absolutePath, file.name)
    }
}
