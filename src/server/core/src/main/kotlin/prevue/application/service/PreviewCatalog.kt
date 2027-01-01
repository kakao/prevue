package prevue.application.service

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import prevue.domain.model.ComposableDefinition
import prevue.domain.model.ComposablePreview
import prevue.domain.model.ComposablePreviews
import prevue.domain.model.PreviewFile
import prevue.domain.model.PreviewSpec
import prevue.domain.model.FileMatch
import prevue.domain.model.SourceIndex
import prevue.domain.model.PreviewIndex
import prevue.domain.model.SourceId
import prevue.domain.model.SourceFile
import prevue.common.runCatchingCancellable
import prevue.application.port.PreviewRepository
import prevue.application.port.SourceFileRepository
import prevue.domain.model.WorkspaceEvent

@SingleIn(AppScope::class)
class PreviewCatalog @Inject internal constructor(
    private val ws: Workspace,
    private val previews: PreviewRepository,
    private val sources: SourceFileRepository,
) {
    private data class Entry(
        val file: SourceFile, val mtimeMs: Long, val fqns: Map<String, String>, val calls: Map<String, List<String>>, val composables: List<String>,
        val innerComposables: List<String>,
    ) {
        val functions get() = fqns.keys.toList()

        fun sameListing(other: Entry?) = other != null && copy(mtimeMs = 0) == other.copy(mtimeMs = 0)
    }

    sealed interface Listing {
        data object Building : Listing
        data object Failed : Listing
        class Ready(val index: PreviewIndex) : Listing
    }

    private enum class Phase { BUILDING, READY, FAILED }

    private class Catalog(val byFile: Map<SourceId, Entry> = emptyMap(), val phase: Phase = Phase.BUILDING) {
        val index: PreviewIndex by lazy {
            val composables = definitions(Entry::composables)
            val inner = definitions(Entry::innerComposables) - composables.keys
            val files = byFile.values.filter { it.functions.isNotEmpty() }
                .map { e ->
                    val projectCalls = e.calls.mapValues { (_, names) -> names.filter(composables::containsKey) }
                    PreviewFile(e.file, e.mtimeMs, e.functions, projectCalls, e.fqns)
                }
                .sortedByDescending { it.mtimeMs }
            PreviewIndex(files, composables, inner)
        }

        private fun definitions(names: (Entry) -> List<String>) = byFile.values.sortedBy { it.file.id.location }
            .flatMap { e -> names(e).map { it to ComposableDefinition(e.file) } }
            .groupBy({ it.first }, { it.second })
    }

    private val catalog = MutableStateFlow(Catalog())

    fun findSource(path: String): SourceFile? = sources.find(path)?.let(sources::source)

    fun resolveFile(fileName: String): FileMatch = sources.resolve(fileName)

    fun sourceIndex(): SourceIndex? = sources.index()

    fun listPreviews(path: String): List<PreviewSpec> = listPreviews(sources.requireProjectSource(path))

    fun listPreviews(file: SourceId): List<PreviewSpec> = previews.inFile(file)

    fun list(): List<PreviewFile>? = index()?.files

    fun listing(): Listing {
        val snapshot = catalog.value
        return when (snapshot.phase) {
            Phase.BUILDING -> Listing.Building
            Phase.FAILED -> Listing.Failed
            Phase.READY -> Listing.Ready(snapshot.index)
        }
    }

    fun index(): PreviewIndex? = (listing() as? Listing.Ready)?.index

    fun previewsOf(composable: String): ComposablePreviews? {
        val index = index() ?: return null
        val name = composable.trim().removeSuffix("()").substringAfterLast('.')
        val found = index.files.flatMap { f ->
            f.functions.filter { name in f.calls[it].orEmpty() }
                .mapNotNull { fn -> f.fqns[fn]?.let { ComposablePreview(it, fn, f.file) } }
        }
        return ComposablePreviews(name, index.composables[name].orEmpty(), found)
    }

    internal fun moduleOf(composable: String): String? {
        val index = index() ?: return null
        val definitions = index.composables[composable] ?: index.innerComposables[composable]
        return definitions.orEmpty().map { it.file.module }.distinct().singleOrNull()
    }

    internal suspend fun build() {
        val result = runCatchingCancellable {
            for (f in sources.sourceFiles()) {
                currentCoroutineContext().ensureActive()
                scan(f)
            }
            currentCoroutineContext().ensureActive()
            catalog.update { Catalog(it.byFile, Phase.READY).also { ready -> ready.index } }
        }
        if (result.isFailure) catalog.update { Catalog(it.byFile, Phase.FAILED) }
        ws.emit(WorkspaceEvent.PreviewFilesChanged)
        result.getOrThrow()
    }

    internal fun update(changed: List<SourceId>, deleted: List<SourceId>) {
        var hit = false
        for (f in deleted) hit = put(f, null) or hit
        for (f in changed) hit = scan(sources.source(f)) or hit
        if (hit && catalog.value.phase == Phase.READY) ws.emit(WorkspaceEvent.PreviewFilesChanged)
    }

    private fun scan(file: SourceFile): Boolean =
        put(file.id, if (file.kotlin && file.hosted) read(file) else null)

    private fun put(c: SourceId, entry: Entry?): Boolean {
        val old = catalog.getAndUpdate {
            when {
                it.byFile[c] == entry -> it
                entry == null -> Catalog(it.byFile - c, it.phase)
                else -> Catalog(it.byFile + (c to entry), it.phase)
            }
        }.byFile[c]
        return if (old == null) entry != null else !old.sameListing(entry)
    }

    private fun read(f: SourceFile): Entry? {
        val mtime = sources.modifiedAt(f.id) ?: return null
        val text = sources.read(f.id) ?: return null
        val fqns = if (text.contains("Preview")) previewFunctions(f) else emptyMap()
        if (fqns.isEmpty() && !text.contains("Composable")) return null
        val outline = previews.outline(text, fqns.keys)
        if (fqns.isEmpty() && outline.composables.isEmpty() && outline.innerComposables.isEmpty()) return null
        return Entry(f, mtime, fqns, outline.calls, outline.composables, outline.innerComposables)
    }

    private fun previewFunctions(f: SourceFile): Map<String, String> = runCatchingCancellable { previews.inFile(f.id) }
        .getOrElse { e -> System.err.println("[prevue] ${f.name}의 프리뷰를 읽지 못해 빠른 열기에서 뺀다: $e"); emptyList() }
        .associate { it.functionName to it.fqn }
}
