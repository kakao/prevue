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

    data class Outcome(val patched: Int, val stale: Phrase?, val compile: CompileResult?, val lines: Int?) {
        val same: Boolean get() = patched == 0 && stale == null
    }

    fun rememberValues(): Int {
        val files = sources.valueFiles()
        val read = files.mapNotNull { f -> sources.read(f)?.let { f.id to it } }
        known.update { it + read }
        return files.size
    }

    suspend fun apply(files: List<ResourceFile>): Outcome {
        val t = clock.nowNs()
        val batch = Batch(values?.takeIf { it.ready() })
        for (f in files) {
            val old = known.value[f.id]
            val text = read(f)
            if (text != old) batch.judge(f, old, text)
        }
        val n = batch.put()
        batch.commit()
        val compile = if (n == 0) null else CompileResult(true, CompileResult.RESOURCES, "리소스 값 ${n}개를 Gradle 없이 바꿨다",
            clock.elapsedMs(t), batch.patchedPaths())
        return Outcome(n, batch.stale, compile, batch.lines())
    }

    private inner class Batch(private val values: ResourceValues?) {
        private val puts = ArrayList<Put>()
        val added = ArrayList<ResourceKey>()
        private val settled = HashMap<ResourceId, String?>()
        var stale: Phrase? = null
            private set

        suspend fun judge(f: ResourceFile, old: String?, text: String?) {
            val v = values
            when {
                v == null -> settle(f, text, phrase("resource.noLayer"))
                text == null -> settle(f, null, phrase("resource.fileGone"))
                old == null -> settle(f, text, phrase("resource.newFile"))
                else -> plan(v, f, old, text)
            }
        }

        private suspend fun plan(v: ResourceValues, f: ResourceFile, old: String, text: String) {
            val after = v.parse(f, text) ?: return markStale(f, phrase("resource.unreadable"))
            val before = v.parse(f, old) ?: return settle(f, text, phrase("resource.unreadableBefore"))
            val now = v.lookup((before + after).mapTo(LinkedHashSet()) { it.key })
            val p = ResourcePolicy.plan(before, after, now::getValue)
            p.stale?.let { markStale(f, it) }
            val keys = p.patch + declared(v, f, before.map { it.key }.filter { now[it] is ResourceLookup.Value }, p.added)
            if (keys.isEmpty()) settled[f.id] = text else puts += Put(f, text, keys)
        }

        private suspend fun declared(v: ResourceValues, f: ResourceFile, siblings: List<ResourceKey>, added: List<ResourceKey>): List<ResourceKey> {
            if (added.isEmpty()) return added
            if (v.declare(f, siblings, added)) return added.also { this.added += it }
            markStale(f, ResourcePolicy.undeclared(added.first()))
            return emptyList()
        }

        suspend fun put(): Int {
            val v = values ?: return 0
            var n = 0
            for (p in puts) {
                if (v.put(p.file, p.text, p.keys)) { n += p.keys.size; settled[p.file.id] = p.text }
                else markStale(p.file, phrase("resource.putFailed"))
            }
            return n
        }

        fun commit() = known.update { now ->
            now - settled.filterValues { it == null }.keys + settled.mapNotNull { (k, v) -> v?.let { k to it } }
        }

        fun patchedPaths(): List<String> = puts.map { it.file.path }

        fun lines(): Int? = puts.maxOfOrNull { Lines.count(it.text) }

        private fun settle(f: ResourceFile, text: String?, why: Phrase) {
            markStale(f, why)
            settled[f.id] = text
        }

        private fun markStale(f: ResourceFile, why: Phrase) { if (stale == null) stale = phrase("resource.inFile", "file" to f.name, "why" to why) }
    }

    private suspend fun read(f: ResourceFile): String? {
        val until = clock.nowMs() + SETTLE_MS
        while (true) {
            val text = sources.read(f)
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
