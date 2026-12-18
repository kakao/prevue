package prevue.application.service

import prevue.application.domain.model.ResourceFile
import prevue.application.domain.model.ResourceId
import prevue.application.domain.model.SourceId
import prevue.application.domain.model.WatchedId
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import prevue.application.domain.model.Phrase
import prevue.application.domain.model.phrase
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import prevue.application.domain.model.CompileResult
import prevue.application.lang.MonotonicClock
import prevue.application.domain.model.ResourceKey
import prevue.application.domain.model.ResourceLookup
import prevue.application.port.ResourceValues
import prevue.application.port.SourceFileRepository
import prevue.application.domain.rule.ResourcePolicy

@SingleIn(AppScope::class)
@Inject
class ResourcePatches(
    private val values: ResourceValues?,
    private val sources: SourceFileRepository,
    private val clock: MonotonicClock,
) {
    private val known = MutableStateFlow(emptyMap<ResourceId, String>())
    private val stamps = MutableStateFlow(emptyMap<ResourceId, Long?>())

    private fun stampsOf(files: List<ResourceFile>) = files.associate { it.id to sources.modifiedAt(it) }

    data class Outcome(val patched: Int, val stale: Phrase?, val compile: CompileResult?, val lines: Int?, val added: Boolean = false) {
        val same: Boolean get() = patched == 0 && stale == null
    }

    fun rememberValues(): Int {
        val files = sources.valueFiles()
        val read = files.mapNotNull { file -> sources.read(file)?.let { file.id to it } }
        known.update { it + read }
        stamps.update { it + stampsOf(files) }
        return files.size
    }

    suspend fun behind(): List<ResourceFile> {
        val layer = values?.takeIf { it.ready() } ?: return emptyList()
        return sources.valueFiles().filter { file -> file.id in known.value && sources.modifiedAt(file).let { it != null && it != stamps.value[file.id] } }
            .filter { file -> sources.read(file)?.let { layer.parse(file, it) } != null }
    }

    fun changedSincePrepared(): List<ResourceFile> {
        val prepared = values?.preparedAtMs ?: return emptyList()
        return sources.valueFiles().filter { file -> sources.modifiedAt(file)?.let { it > prepared } == true }
    }

    suspend fun catchUp(files: List<ResourceFile>): Outcome {
        val startedNs = clock.nowNs()
        val batch = Batch(values?.takeIf { it.ready() })
        val all = sources.valueFiles()
        for (file in files) known.value[file.id]?.let { batch.judgeBehind(file, it, all) }
        return outcome(batch, startedNs)
    }

    suspend fun apply(files: List<ResourceFile>): Outcome {
        val startedNs = clock.nowNs()
        val batch = Batch(values?.takeIf { it.ready() })
        stamps.update { it + stampsOf(files) }
        for (file in files) {
            val old = known.value[file.id]
            val text = read(file)
            if (text != old) batch.judge(file, old, text)
        }
        return outcome(batch, startedNs)
    }

    private suspend fun outcome(batch: Batch, startedNs: Long): Outcome {
        val n = batch.put()
        batch.commit()
        val compile = if (n == 0) null else CompileResult(true, CompileResult.RESOURCES, "리소스 값 ${n}개를 Gradle 없이 바꿨다",
            clock.elapsedMs(startedNs), batch.patchedPaths())
        return Outcome(n, batch.stale, compile, batch.lines(), batch.added.isNotEmpty())
    }

    private inner class Batch(private val values: ResourceValues?) {
        private val puts = ArrayList<Put>()
        val added = ArrayList<ResourceKey>()
        private val settled = HashMap<ResourceId, String?>()
        var stale: Phrase? = null
            private set

        suspend fun judge(file: ResourceFile, old: String?, text: String?) {
            val layer = values
            when {
                layer == null -> settle(file, text, phrase("resource.noLayer"))
                text == null -> settle(file, null, phrase("resource.fileGone"))
                old == null -> settle(file, text, phrase("resource.newFile"))
                else -> plan(layer, file, old, text)
            }
        }

        suspend fun judgeBehind(file: ResourceFile, text: String, all: List<ResourceFile>) {
            val layer = values ?: return markStale(file, phrase("resource.noLayer"))
            val entries = layer.parse(file, text) ?: return markStale(file, phrase("resource.unreadable"))
            val keys = entries.mapTo(LinkedHashSet()) { it.key }
            val now = layer.lookup(keys + keys.map { it.copy(qualifiers = "") })
            val others = all.filter { it.id != file.id }.mapNotNull { other -> known.value[other.id]?.let { other to it } }
            val elsewhere = entries.filter { now[it.key] != ResourceLookup.Value(it.value) }.map { it.key }.filterTo(HashSet()) { key ->
                others.any { (other, body) -> "\"${key.name}\"" in body && layer.parse(other, body)?.any { it.key == key } == true }
            }
            place(layer, file, text, ResourcePolicy.behind(entries, now::getValue) { it in elsewhere }, keys.toList())
        }

        private suspend fun plan(layer: ResourceValues, file: ResourceFile, old: String, text: String) {
            val after = layer.parse(file, text) ?: return markStale(file, phrase("resource.unreadable"))
            val before = layer.parse(file, old) ?: return settle(file, text, phrase("resource.unreadableBefore"))
            val now = layer.lookup(((before - after.toSet()) + (after - before.toSet())).mapTo(LinkedHashSet()) { it.key })
            place(layer, file, text, ResourcePolicy.plan(before, after, now::getValue), before.map { it.key })
        }

        private suspend fun place(layer: ResourceValues, file: ResourceFile, text: String, plan: ResourcePolicy.Plan, keysInFile: List<ResourceKey>) {
            plan.stale?.let { markStale(file, it) }
            val keys = plan.patch + declared(layer, file, keysInFile, plan.added)
            if (keys.isEmpty()) settled[file.id] = text else puts += Put(file, text, keys)
        }

        private suspend fun declared(layer: ResourceValues, file: ResourceFile, keysInFile: List<ResourceKey>, added: List<ResourceKey>): List<ResourceKey> {
            if (added.isEmpty()) return added
            val siblings = layer.lookup(keysInFile).filterValues { it is ResourceLookup.Value }.keys
            if (layer.declare(file, siblings, added)) return added.also { this.added += it }
            markStale(file, ResourcePolicy.undeclared(added.first()))
            return emptyList()
        }

        suspend fun put(): Int {
            val layer = values ?: return 0
            var n = 0
            for (item in puts) {
                if (layer.put(item.file, item.text, item.keys)) { n += item.keys.size; settled[item.file.id] = item.text }
                else markStale(item.file, phrase("resource.putFailed"))
            }
            return n
        }

        fun commit() = known.update { now ->
            now - settled.filterValues { it == null }.keys + settled.mapNotNull { (id, text) -> text?.let { id to it } }
        }

        fun patchedPaths(): List<String> = puts.map { it.file.path }

        fun lines(): Int? = puts.maxOfOrNull { Lines.count(it.text) }

        private fun settle(file: ResourceFile, text: String?, why: Phrase) {
            markStale(file, why)
            settled[file.id] = text
        }

        private fun markStale(file: ResourceFile, why: Phrase) { if (stale == null) stale = phrase("resource.inFile", "file" to file.name, "why" to why) }
    }

    private suspend fun read(file: ResourceFile): String? {
        val until = clock.nowMs() + SETTLE_MS
        while (true) {
            val text = sources.read(file)
            if (!text.isNullOrEmpty() || clock.nowMs() >= until) return text
            delay(50)
        }
    }

    private class Put(val file: ResourceFile, val text: String, val keys: List<ResourceKey>)

    fun resource(path: String, observed: SourceId? = null): ResourceFile? = sources.resource(path, observed)

    fun seen(files: List<ResourceFile>): Map<WatchedId, Long> = files.associate { it.id to (sources.modifiedAt(it) ?: 0L) }

    private companion object {
        const val SETTLE_MS = 500L
    }
}
