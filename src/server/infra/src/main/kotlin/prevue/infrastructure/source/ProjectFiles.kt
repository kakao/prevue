package prevue.infrastructure.source

import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.InvalidPathException
import java.nio.file.Path
import java.nio.file.attribute.BasicFileAttributes
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import prevue.application.domain.model.SourceIndex
import prevue.application.domain.model.SourceId
import prevue.application.domain.model.ObservedSource
import prevue.application.domain.model.SourceFile
import prevue.application.domain.model.ResourceFile
import prevue.application.domain.model.ResourceId
import prevue.application.domain.model.WatchRoot
import prevue.application.domain.model.ModuleGraph
import prevue.application.port.SourceFileRepository
import prevue.application.lang.PrevueDispatchers

internal class ProjectFiles(
    private val repoRoot: File, private val graph: ModuleGraph, private val dispatchers: PrevueDispatchers, scope: CoroutineScope,
    watchRoots: List<WatchRoot>, addedDirs: List<File> = emptyList(),
) : SourceFileRepository {
    private sealed interface State {
        class Building(val pending: List<List<Change>>) : State
        class Ready(val files: Map<String, List<String>>) : State
        class Failed(val cause: Throwable) : State
    }

    private data class Change(val name: String, val rel: String, val there: Boolean)

    private val state = MutableStateFlow<State>(State.Building(emptyList()))
    private val absoluteRoot = repoRoot.toPath().toAbsolutePath().normalize()
    private val canonicalRoot = repoRoot.canonicalFile.toPath()
    private val watchedDirs = watchRoots.map { File(it.location) }
    private val sourceRoots = graph.roots.map { Path.of(it.location) }
    private val candidateRoots = if (absoluteRoot == canonicalRoot) sourceRoots else sourceRoots.map {
        if (it.startsWith(canonicalRoot)) absoluteRoot.resolve(canonicalRoot.relativize(it)) else it
    }
    private val projectDirs = (listOf(repoRoot) + sourceRoots.map(Path::toFile) + graph.resRoots.map { File(it.location) } + addedDirs)
        .map { it.canonicalFile } + watchedDirs

    private suspend fun build() {
        val walked = try {
            withContext(dispatchers.io) { walk() }
        } catch (e: CancellationException) {
            state.value = State.Failed(e)
            throw e
        } catch (e: Throwable) {
            state.value = State.Failed(IllegalStateException("소스 색인을 짓지 못했다", e))
            return
        }
        state.update { s -> State.Ready(s.pendingOrEmpty().fold(walked) { m, changes -> m.applied(changes) ?: m }) }
    }

    private fun State.pendingOrEmpty() = (this as? State.Building)?.pending.orEmpty()

    private suspend fun walk(): Map<String, List<String>> {
        val files = sortedMapOf<String, MutableList<String>>()
        val ctx = currentCoroutineContext()
        absoluteRoot.toFile().walkTopDown().onEnter { ctx.ensureActive(); it.name !in SKIP }
            .filter { it.isFile && (it.extension == "kt" || it.extension == "java") }
            .forEach {
                ctx.ensureActive()
                files.getOrPut(it.name) { mutableListOf() } += absoluteRoot.relativize(it.toPath()).slashString()
            }
        return files
    }

    fun read(file: File): String? = try { file.readText() } catch (_: IOException) { null }

    override fun find(path: String): SourceId? = try {
        val real = File(path).toPath().toRealPath()
        if (Files.isRegularFile(real)) SourceId(real.toString()) else null
    } catch (_: IOException) {
        null
    } catch (_: InvalidPathException) {
        null
    }

    override fun isPathTarget(target: String): Boolean = target.endsWith(".kt") || target.contains('/') || has(File(target))

    override fun identify(path: String): SourceId = SourceId(File(path).canonicalPath)

    override fun source(id: SourceId): SourceFile {
        val file = File(id.location)
        val watched = watchedDirs.any { file.isUnder(it) }
        return SourceFile(
            id, file.name, file.nameWithoutExtension, graph.ownerOf(file),
            hosted = graph.contains(file) || watched,
            kotlin = file.extension == "kt",
            sourceSet = graph.sourceSetOf(file),
            watched = watched,
        )
    }

    override fun inProject(id: SourceId): Boolean = File(id.location).canonicalFile.let { file -> projectDirs.any(file::isUnder) }

    override fun read(id: SourceId): String? = read(File(id.location))

    override fun modifiedAt(id: SourceId): Long? = modifiedAt(File(id.location))

    fun modifiedAt(file: File): Long? = try {
        Files.readAttributes(file.toPath(), BasicFileAttributes::class.java).takeIf { it.isRegularFile }?.lastModifiedTime()?.toMillis()
    } catch (_: IOException) { null } catch (_: InvalidPathException) { null }

    override fun resource(path: String, observed: SourceId?): ResourceFile? {
        val file = File(path)
        val folder = file.parentFile ?: return null
        if (file.extension != "xml" || !folder.name.startsWith("values") || folder.parentFile?.name != "res") return null
        val id = ResourceId(observed?.location ?: file.canonicalPath, folder.name)
        return ResourceFile(id, file.absolutePath, file.name)
    }

    override fun read(resource: ResourceFile): String? = read(File(resource.path))

    override fun modifiedAt(resource: ResourceFile): Long? = modifiedAt(File(resource.path))

    override fun valueFiles(): List<ResourceFile> = ValueDirs.of(graph.resRoots.map { File(it.location) }).flatMap { dir ->
        dir.listFiles { it.isFile }.orEmpty().sortedBy { it.name }.mapNotNull { resource(it.path) }
    }

    fun has(file: File): Boolean = modifiedAt(file) != null

    override fun update(created: List<ObservedSource>, deleted: List<ObservedSource>): Boolean {
        val changes = observed(created + deleted)
        var changed = false
        state.update { s ->
            changed = false
            when (s) {
                is State.Building -> State.Building(s.pending + listOf(changes))
                is State.Ready -> s.files.applied(changes)?.let { changed = true; State.Ready(it) } ?: s
                is State.Failed -> s
            }
        }
        return changed
    }

    private fun observed(files: List<ObservedSource>): List<Change> = files.mapNotNull { observation ->
        val file = File(observation.path)
        if (file.extension != "kt" && file.extension != "java") return@mapNotNull null
        val rel = repoRelative(file.toPath().toAbsolutePath().normalize()) ?: return@mapNotNull null
        if (rel.parent?.any { it.toString() in SKIP } == true) return@mapNotNull null
        Change(observation.name, rel.slashString(), file.isFile)
    }.distinct()

    private fun Map<String, List<String>>.applied(observed: List<Change>): Map<String, List<String>>? {
        val changes = observed.filter { c -> (c.rel in get(c.name).orEmpty()) != c.there }
        if (changes.isEmpty()) return null
        val next = toSortedMap()
        for ((name, r, there) in changes) {
            val l = if (there) (next[name].orEmpty() + r).sorted() else next[name].orEmpty() - r
            if (l.isEmpty()) next.remove(name) else next[name] = l
        }
        return next
    }

    private fun repoRelative(path: Path): Path? = when {
        path.startsWith(canonicalRoot) -> canonicalRoot.relativize(path)
        path.startsWith(absoluteRoot) -> absoluteRoot.relativize(path)
        else -> null
    }

    private fun Path.slashString() = toString().replace(File.separatorChar, '/')

    override fun index(): SourceIndex? = ready()?.let { files ->
        SourceIndex(absoluteRoot.toString(), sourceRoots.map { repoRelative(it)?.slashString() ?: it.toString() }, files)
    }

    override suspend fun sourceFiles(): List<SourceFile> {
        val done = state.first { it !is State.Building }
        if (done is State.Failed) throw done.cause
        return (done as State.Ready).files.values.asSequence().flatten().filter { it.endsWith(".kt") }
            .map(canonicalRoot::resolve).filter { path -> sourceRoots.any { path.startsWith(it) } }
            .map { identify(it.toString()) }.distinct().map(::source).toList()
    }

    override fun resolve(fileName: String) = FilePolicy.match(candidates(fileName), candidateRoots)

    override fun candidates(fileName: String): List<String> = ready()?.get(fileName).orEmpty().map(::abs)

    private fun ready() = (state.value as? State.Ready)?.files

    private fun abs(rel: String) = absoluteRoot.resolve(rel).toString()

    private companion object {
        val SKIP = setOf(".git", "build", ".gradle", ".kotlin", ".idea")
    }

    init {
        scope.launch(start = CoroutineStart.UNDISPATCHED) { build() }
    }
}
