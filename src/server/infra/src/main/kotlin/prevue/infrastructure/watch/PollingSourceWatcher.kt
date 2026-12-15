package prevue.infrastructure.watch

import prevue.application.lang.MonotonicClock
import prevue.application.lang.Clock
import java.io.File
import java.nio.file.Files
import java.util.Locale
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.FlowCollector
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.buffer
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import prevue.infrastructure.source.isUnder
import prevue.application.lang.runCatchingCancellable
import prevue.application.domain.model.SourceChange
import prevue.application.domain.model.SourceId
import prevue.application.domain.model.ObservedSource
import prevue.application.port.SourceWatcher
import prevue.application.lang.PrevueDispatchers

// 외부: macOS 의 WatchService 는 폴링 구현이고 감도가 초 단위다
internal class PollingSourceWatcher(
    private val monotonic: MonotonicClock,
    private val clock: Clock,
    private val roots: List<File>,
    private val dispatchers: PrevueDispatchers,
    private val extension: String = "kt",
) : SourceWatcher {
    var hotPeriodMs = 100L
    var periodMs = 300L
    var debounceMs = 150L
    var debounceStepMs = 40L
    var statSliceTicks = 8
    var dirEveryTicks = 2
    var rewalkMs = 30_000L
    var hotMax = 32

    private val _stats = MutableStateFlow<Map<String, Any?>>(emptyMap())
    override val stats: Map<String, Any?> get() = _stats.value

    override fun changes(hot: () -> List<SourceId>, alreadyShown: (SourceId, Long) -> Boolean): Flow<SourceChange> =
        flow { Scan(hot, alreadyShown).run(this) }.buffer(Channel.RENDEZVOUS).flowOn(dispatchers.io)

    private class Batch {
        val changed = LinkedHashSet<File>()
        val created = LinkedHashSet<File>()
        val deleted = LinkedHashMap<File, ObservedSource>()
        fun isEmpty() = changed.isEmpty() && created.isEmpty() && deleted.isEmpty()
    }

    private inner class Scan(private val hotFiles: () -> List<SourceId>, private val alreadyShown: (SourceId, Long) -> Boolean) {
        private val files = HashMap<File, Long>()
        private val dirs = HashMap<File, Long>()
        private val hot = LinkedHashSet<File>()
        private val inodes = HashMap<File, Any>()
        private val observed = HashMap<File, ObservedSource>()

        private var order: Array<File> = emptyArray()
        private var cursor = 0
        private var stale = true
        private var lastWalkNs = 0L

        private var ticks = 0L; private var slowTicks = 0L
        private var hotNs = 0L; private var dirNs = 0L; private var sliceNs = 0L; private var walkNs = 0L

        suspend fun run(out: FlowCollector<SourceChange>) {
            roots.forEach { register(it) }
            val started = monotonic.nowNs()
            lastWalkNs = monotonic.nowNs()
            val slowEvery = maxOf(1L, periodMs / hotPeriodMs)
            while (true) {
                delay(hotPeriodMs)
                val b = Batch()
                timed({ hotNs += it }) { b.changed += hotPass() }
                if (ticks % slowEvery == 0L) slowPass(b)
                ticks++
                updateStats(started)
                if (!b.isEmpty()) settled(b)?.let { out.emit(it) }
            }
        }

        private inline fun timed(add: (Long) -> Unit, block: () -> Unit) {
            val t = monotonic.nowNs()
            block()
            add(monotonic.nowNs() - t)
        }

        private fun slowPass(b: Batch) {
            timed({ dirNs += it }) { if (slowTicks % dirEveryTicks == 0L) dirPass(b) }
            timed({ sliceNs += it }) { slicePass(b.changed) }
            if (monotonic.elapsedMs(lastWalkNs) >= rewalkMs) {
                lastWalkNs = monotonic.nowNs()
                timed({ walkNs += it }) { rewalk(b) }
            }
            slowTicks++
        }

        private fun rewalk(b: Batch) {
            val gone = files.keys.filter { !it.isFile }
            forget(gone, b.deleted)
            if (dirs.keys.removeIf { !it.isDirectory }) stale = true
            roots.forEach { register(it, b.created) }
        }

        private fun updateStats(started: Long) {
            val busy = hotNs + dirNs + sliceNs + walkNs
            val slow = maxOf(1, slowTicks)
            _stats.value = mapOf("files" to files.size, "dirs" to dirs.size, "hotSet" to hot.size, "ticks" to ticks,
                "hotPeriodMs" to hotPeriodMs, "periodMs" to periodMs,
                "cpuPct" to String.format(Locale.ROOT, "%.2f", busy * 100.0 / (monotonic.nowNs() - started)),
                "usPerTick" to mapOf("hot" to hotNs / ticks / 1000, "dir" to dirNs / slow / 1000,
                    "slice" to sliceNs / slow / 1000, "walk" to walkNs / slow / 1000))
        }

        private suspend fun settled(b: Batch): SourceChange? {
            val changed = b.changed
            if (changed.isNotEmpty()) settle(changed)
            changed += hotPass()
            val batch = changed.toList()
            remember(batch)
            val existing = batch.filter { it.isFile }
            val created = b.created.filter { it.isFile }
            if (existing.isEmpty() && b.created.isEmpty() && b.deleted.isEmpty()) return null
            val mtime = (existing + created).maxOfOrNull { it.lastModified() } ?: clock.nowMs()
            val changedSources = existing.map(::confirmed)
            return SourceChange(changedSources, mtime, clock.nowMs(), monotonic.nowNs(),
                created.map(::confirmed), b.deleted.filterKeys { !it.isFile }.values.toList())
        }

        private fun confirmed(file: File): ObservedSource = observed[file] ?: track(file, file.lastModified())

        private fun remember(batch: List<File>) {
            batch.forEach {
                files[it] = it.lastModified()
                if (it.isFile) observed[it] = observation(it)
                inode(it)?.let { i -> inodes[it] = i }
            }
            hot += batch
            while (hot.size > hotMax) hot.remove(hot.first())
        }

        private suspend fun settle(changed: Set<File>) {
            if (changed.all { f -> val old = inodes[f]; old != null && inode(f) != old }) return
            val start = monotonic.nowNs()
            var last = changed.associateWith { it.lastModified() to it.length() }
            while (monotonic.elapsedMs(start) < debounceMs) {
                delay(debounceStepMs)
                val now = changed.associateWith { it.lastModified() to it.length() }
                if (now == last) return
                last = now
            }
        }

        private fun inode(f: File): Any? = runCatchingCancellable { Files.getAttribute(f.toPath(), "unix:ino") }.getOrNull()

        private fun hotPass(): Set<File> {
            val shown = hotFiles().map { File(it.location) }
            shown.forEach(::baselineOutsideRoots)
            val changed = hotChanges(shown)
            noteInodes(hot + shown, except = changed)
            return changed
        }

        private fun hotChanges(shown: List<File>): Set<File> {
            val changed = hot.filterTo(LinkedHashSet()) { file -> files[file] != file.lastModified() }
            shown.filterTo(changed) { file -> file.isFile && files[file] != file.lastModified() }
            return changed
        }

        private fun baselineOutsideRoots(file: File) {
            if (!file.isFile || file in files || roots.any(file::isUnder)) return
            val mtime = file.lastModified()
            if (alreadyShown(SourceId(file.path), mtime)) track(file, mtime)
        }

        private fun noteInodes(of: Iterable<File>, except: Set<File>) {
            for (file in of) if (file !in except && file !in inodes) inode(file)?.let { inodes[file] = it }
        }

        private fun dirPass(b: Batch) {
            val fresh = ArrayList<File>()
            val touched = ArrayList<File>()
            for (e in dirs.entries) {
                val cur = e.key.lastModified()
                if (cur == e.value) continue
                e.setValue(cur)
                touched += e.key
                rescan(e.key, b, fresh)
            }
            if (touched.isNotEmpty()) sweep(touched.toSet(), b.deleted)
            fresh.forEach { register(it, b.created) }
        }

        private fun rescan(dir: File, b: Batch, fresh: MutableList<File>) {
            for (k in dir.listFiles().orEmpty()) {
                if (k.isDirectory) { if (k !in dirs) fresh += k; continue }
                if (k.extension != extension) continue
                val m = k.lastModified()
                val known = files[k]
                if (known == null) { track(k, m); b.created += k } else if (known != m) b.changed += k
            }
        }

        private fun sweep(at: Set<File>, deleted: MutableMap<File, ObservedSource>) {
            forget(files.keys.filter { it.parentFile in at && !it.isFile }, deleted)
        }

        private fun forget(gone: List<File>, deleted: MutableMap<File, ObservedSource>) {
            if (gone.isEmpty()) return
            for (file in gone) {
                observed.remove(file)?.let { deleted[file] = it }
                files.remove(file)
                hot.remove(file)
                inodes.remove(file)
            }
            stale = true
        }

        private fun slicePass(changed: MutableSet<File>) {
            if (stale) { order = files.keys.toTypedArray(); cursor = 0; stale = false }
            if (order.isEmpty()) return
            val n = (order.size + statSliceTicks - 1) / statSliceTicks
            repeat(n) {
                val f = order[cursor]
                cursor = (cursor + 1) % order.size
                val known = files[f]
                if (known != null && known != f.lastModified()) changed += f
            }
        }

        private fun register(dir: File, created: MutableSet<File>? = null) {
            for (f in dir.walkTopDown()) {
                if (f.isDirectory) { if (dirs.putIfAbsent(f, f.lastModified()) == null) stale = true }
                else if (f.extension == extension && f !in files) { track(f, f.lastModified()); created?.add(f) }
            }
        }

        private fun track(file: File, mtime: Long): ObservedSource {
            files[file] = mtime
            stale = true
            return observation(file).also { observed[file] = it }
        }

        private fun observation(file: File) = ObservedSource(SourceId(file.canonicalPath), file.path, file.name)
    }
}
