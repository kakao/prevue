package prevue.server.fake

import prevue.domain.model.TextEntry
import prevue.domain.model.TypeResult
import prevue.domain.model.ResourceFile
import prevue.application.port.LiveLook
import prevue.domain.model.Verbatim
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import prevue.domain.model.Bitmap
import prevue.domain.model.CompileResult
import prevue.domain.model.FailureKind
import prevue.domain.model.Frame
import prevue.domain.model.LiteralTable
import prevue.application.port.LiveSession
import prevue.application.port.LiveSessionFactory
import prevue.domain.model.PreviewSpec
import prevue.domain.model.RenderOutput
import prevue.domain.model.RenderArtifact
import prevue.domain.model.SourceId
import prevue.domain.model.SourceRoot
import prevue.application.port.Compiler
import prevue.application.port.PendingRender
import prevue.application.port.PreviewRenderer
import prevue.application.port.RendererMeter
import prevue.application.port.RenderFiles
import prevue.domain.model.ResourceEntry
import prevue.domain.model.ResourceKey
import prevue.domain.model.ResourceLookup
import prevue.application.port.ResourceValues
import prevue.common.Clock

class FakePreviewRenderer(val outDir: File) : PreviewRenderer, RendererMeter, LiveSessionFactory {
    override val outputLocation: String get() = outDir.absolutePath
    val shown = CopyOnWriteArrayList<PreviewSpec>()
    val ownLoaderShown = CopyOnWriteArrayList<PreviewSpec>()
    @Volatile var showGate: CountDownLatch? = null
    val showEntered = Semaphore(0)
    @Volatile var showThrows: Throwable? = null
    @Volatile var showThrowsIf: ((PreviewSpec) -> Throwable?)? = null
    @Volatile var onShow: ((PreviewSpec) -> Unit)? = null
    @Volatile var codeGate: CountDownLatch? = null
    val codeEntered = Semaphore(0)
    @Volatile var codeChanges = 0
    @Volatile var holdAfter = Int.MAX_VALUE
    @Volatile var hold = CountDownLatch(0)
    override suspend fun show(p: PreviewSpec, ownLoader: Boolean): PendingRender = render(p, ownLoader)

    val asides = CopyOnWriteArrayList<PreviewSpec>()
    @Volatile var asideGate: CountDownLatch? = null
    val asideEntered = Semaphore(0)
    val treeAsides = CopyOnWriteArrayList<PreviewSpec>()
    override suspend fun showAside(p: PreviewSpec, tree: Boolean): PendingRender {
        val gate = asideGate
        asides += p
        if (tree) treeAsides += p
        asideEntered.release()
        gate?.let { check(it.await(5, TimeUnit.SECONDS)) { "asideGate가 안 풀렸다" } }
        asideThrows?.let { check(!it(p)) { "옆 태스크 예외 — ${p.previewId}" } }
        return asideFails?.takeIf { asideFailsIf(p) }?.let { output(p).failed(asideFailureKind, it) } ?: output(p)
    }
    @Volatile var asideFailureKind = FailureKind.EXCEPTION
    @Volatile var asideFails: String? = null
    @Volatile var asideFailsIf: (PreviewSpec) -> Boolean = { true }
    @Volatile var asideThrows: ((PreviewSpec) -> Boolean)? = null

    val copies = CopyOnWriteArrayList<Pair<String, String>>()
    override fun copyImage(out: RenderOutput, previewId: String): PendingRender {
        copies += out.preview.previewId to previewId
        return output(out.preview.copy(previewId = previewId))
    }

    val opened = CopyOnWriteArrayList<PreviewSpec>()
    val closes = java.util.concurrent.atomic.AtomicInteger()
    val lifecycle = CopyOnWriteArrayList<String>()
    @Volatile var onClose: suspend () -> Unit = {}
    override suspend fun open(p: PreviewSpec, interactive: Boolean, ownLoader: Boolean): LiveSession {
        opened += p
        lifecycle += "open ${p.previewId}"
        return Session(p, render(p, ownLoader))
    }

    private fun render(spec: PreviewSpec, ownLoader: Boolean): PendingRender {
        onShow?.invoke(spec)
        shown += spec
        if (ownLoader) ownLoaderShown += spec
        showEntered.release()
        showGate?.let { check(it.await(5, TimeUnit.SECONDS)) { "showGate가 안 풀렸다" } }
        showThrows?.let { showThrows = null; throw it }
        showThrowsIf?.invoke(spec)?.let { throw it }
        if (shown.size > holdAfter) check(hold.await(5, TimeUnit.SECONDS)) { "hold가 안 풀렸다" }
        exceptions.poll()?.let { return output(spec).failed(FailureKind.EXCEPTION, it) }
        failures.poll()?.let { return output(spec).failed(it, "가짜 $it") }
        return output(spec)
    }

    val exceptions = java.util.concurrent.ConcurrentLinkedQueue<String>()
    val failures = java.util.concurrent.ConcurrentLinkedQueue<FailureKind>()

    val rerenders = java.util.concurrent.atomic.AtomicInteger()
    val frames = java.util.concurrent.ConcurrentLinkedQueue<Frame>()
    @Volatile var moving = false
    @Volatile var tickThrows: Throwable? = null
    val ticks = java.util.concurrent.atomic.AtomicInteger()
    val tickSteps = CopyOnWriteArrayList<Long?>()

    val resized = CopyOnWriteArrayList<PreviewSpec>()
    @Volatile var resizeRefused = false
    @Volatile var reopensToResize = false

    inner class Session(preview: PreviewSpec, override val opened: PendingRender) : LiveSession {
        override var preview: PreviewSpec = preview
            private set
        override fun resize(next: PreviewSpec, widthDp: Int, heightDp: Int): Boolean {
            if (resizeRefused) return false
            resized += next
            preview = next
            return true
        }
        override suspend fun touch(type: String, x: Int, y: Int) { touches += Triple(type, x, y); onTouch(type, x, y) }
        override fun type(text: String): TextEntry = typeError?.let { TypeResult.NoField(it) } ?: textEntry
        override fun scroll(x: Int, y: Int, dx: Float, dy: Float): Boolean { scrolls += listOf(x.toFloat(), y.toFloat(), dx, dy); onScroll(dx, dy); return true }
        override fun tick(forceImage: Boolean, stepMs: Long?): Frame {
            ticks.incrementAndGet()
            tickSteps += stepMs
            tickThrows?.let { tickThrows = null; throw it }
            return frames.poll() ?: if (moving) Frame(true, false, Bitmap(1, 1, IntArray(1)), 0, 0, 0) else Frame(false, true, null, 0, 0, 0)
        }
        override suspend fun look(semantics: Boolean): LiveLook {
            looks.incrementAndGet()
            onLook()
            val drawn = rerender(preview).changed { it.copy(width = lookWidth ?: it.width) }
            return LiveLook(lookFails?.let { drawn.failed(FailureKind.EXCEPTION, it) } ?: drawn, liveTree)
        }
        override fun cover(target: prevue.domain.model.ViewNode, x: Int, y: Int) = cover
        override fun popupAt(x: Int, y: Int) = popup(x, y)
        override fun lists(): List<prevue.domain.model.ListState> { listReads.incrementAndGet(); return liveTree.states }
        override fun semantics(): List<prevue.domain.model.SemanticNode> { semanticsReads.incrementAndGet(); return liveTree.semantics }
        override suspend fun renderAt(ms: Long, frameMs: Long): PendingRender = rerender(preview)
        override suspend fun close() {
            onClose()
            lifecycle += "close ${preview.previewId}"
            closes.incrementAndGet()
        }
    }

    private fun rerender(spec: PreviewSpec): PendingRender { rerenders.incrementAndGet(); return output(spec) }
    @Volatile var onTouch: suspend (String, Int, Int) -> Unit = { _, _, _ -> }
    @Volatile var onLook: suspend () -> Unit = {}
    @Volatile var liveTree = prevue.domain.model.LiveTree(1080, 1920, emptyList())
    @Volatile var popup: (Int, Int) -> prevue.domain.model.Popup? = { _, _ -> null }
    @Volatile var cover: prevue.domain.model.Cover = prevue.domain.model.Cover.Clear
    val looks = java.util.concurrent.atomic.AtomicInteger()
    val listReads = java.util.concurrent.atomic.AtomicInteger()
    val semanticsReads = java.util.concurrent.atomic.AtomicInteger()
    @Volatile var lookFails: String? = null
    @Volatile var lookWidth: Int? = null
    val scrolls = CopyOnWriteArrayList<List<Float>>()
    @Volatile var onScroll: (Float, Float) -> Unit = { _, _ -> }
    val touches = CopyOnWriteArrayList<Triple<String, Int, Int>>()
    @Volatile var typeError: String? = null
    @Volatile var textEntry: TextEntry = TextEntry.Commit.ACCEPTED

    override suspend fun codeChanged() {
        codeChanges++
        counted.clear()
        codeEntered.release()
        codeGate?.let { check(it.await(5, TimeUnit.SECONDS)) { "codeGate가 안 풀렸다" } }
    }
    val patched = CopyOnWriteArrayList<Pair<String, Map<String, Any>>>()
    val dropped = CopyOnWriteArrayList<String>()
    @Volatile var refuses: Set<String> = emptySet()
    override suspend fun patchLiterals(owner: String, values: Map<String, Any>): Boolean {
        val ok = owner !in refuses
        if (ok) patched += owner to values
        return ok
    }
    override fun dropLiterals(owners: Collection<String>) { dropped += owners }
    @Volatile var buildChanges = 0
    override suspend fun buildChanged() { buildChanges++ }
    override fun forgetShapes() {}
    val providerValues = java.util.concurrent.ConcurrentHashMap<String, Int>()
    val providerLabels = java.util.concurrent.ConcurrentHashMap<String, List<String?>>()
    private val counted = java.util.concurrent.ConcurrentHashMap<String, List<String?>>()
    override fun instances(p: PreviewSpec): List<String?> {
        val provider = p.methodParams.firstOrNull()?.get("provider") ?: return listOf(null)
        return counted.getOrPut(provider) { providerLabels[provider] ?: List(providerValues[provider] ?: 1) { null } }
    }
    @Volatile var writeHold: Pair<String, CountDownLatch>? = null
    val writeEntered = Semaphore(0)
    @Volatile var writeParks: String? = null
    @Volatile var writeThrows: Pair<String, Exception>? = null
    private suspend fun awaitWrite(previewId: String) {
        writeThrows?.takeIf { it.first == previewId }?.let { writeThrows = null; throw it.second }
        if (writeParks == previewId) {
            writeParks = null
            writeEntered.release()
            kotlinx.coroutines.awaitCancellation()
        }
        val (id, gate) = writeHold?.takeIf { it.first == previewId } ?: return
        writeHold = null
        writeEntered.release()
        check(gate.await(5, TimeUnit.SECONDS)) { "writeHold가 안 풀렸다" }
    }
    @Volatile var protected: () -> Set<String> = { emptySet() }
    override fun protect(keep: () -> Set<String>) { protected = keep }
    @Volatile var awaitWritesHold: CountDownLatch? = null
    val awaitWritesEntered = Semaphore(0)
    override suspend fun awaitWrites() {
        val gate = awaitWritesHold ?: return
        awaitWritesHold = null
        awaitWritesEntered.release()
        check(gate.await(5, TimeUnit.SECONDS)) { "awaitWritesHold가 안 풀렸다" }
    }

    override fun discard(out: RenderOutput) = listOfNotNull(out.image, out.thumbnail, out.tree).distinct().forEach { File(it.absolutePath).delete() }
    @Volatile var onLost: (() -> Unit)? = null
    override fun lost(out: RenderOutput): Boolean {
        onLost?.invoke()
        return out.image?.let { File(it.absolutePath).isFile } == false
    }

    override val bootstrapMs = 0L
    override val loaderGen = 0
    override val tasksOnLoader = 0
    override val outBytes = 0L
    override val outMaxBytes = 0L
    override val touchModeError: String? = null

    @Volatile var pixels: (PreviewSpec) -> Long? = { it.previewId.hashCode().toLong() }

    private fun PendingRender.failed(kind: FailureKind, why: String) = changed { it.copy(ok = false, failure = kind, message = Verbatim(why)) }

    private fun output(spec: PreviewSpec): PendingRender {
        val image = File(outDir, "${spec.previewId}-0.png").apply { createNewFile() }.let { RenderArtifact(it.absolutePath, it.name) }
        val tree = File(outDir, "${spec.previewId}-0.viewinfo.json").let { RenderArtifact(it.absolutePath, it.name) }
        val out = RenderOutput(
            ok = true, preview = spec, image = null, tree = null,
            width = 100, height = 100, taskMs = 1, renderMs = 1, status = "SUCCESS", failure = null, message = null, freshLoader = false,
            pixels = pixels(spec), reopensToResize = reopensToResize,
        )
        return PendingRender(out) {
            awaitWrite(spec.previewId)
            RenderFiles(image, tree)
        }
    }
}

class FakeCompiler(val overlayDir: File) : Compiler {
    override val overlayLocation: String get() = overlayDir.absolutePath
    @Volatile var ok = true
    @Volatile var fails: (module: String, before: List<String>) -> Boolean = { _, _ -> false }
    val compiled = CopyOnWriteArrayList<List<File>>()
    val compiledBy = CopyOnWriteArrayList<Pair<String, List<File>>>()
    val cleared = CopyOnWriteArrayList<String>()
    @Volatile var overlay: Set<String> = emptySet()
    @Volatile var callers: List<File> = emptyList()
    @Volatile var callerRoots: List<SourceRoot> = emptyList()
    @Volatile var derived: Set<String> = emptySet()
    @Volatile var literals: (File) -> LiteralTable? = { null }

    @Volatile var broken: Set<File> = emptySet()
    @Volatile var needs: Set<File> = emptySet()

    override suspend fun compileSources(module: String, files: List<SourceId>): CompileResult =
        compile(module, files.map { File(it.location) }).copy(sourceIds = files)

    suspend fun compile(module: String, files: List<File>): CompileResult {
        val bad = files.filter { it in broken }
        val ok = ok && bad.isEmpty() && files.map { it.canonicalFile }.containsAll(needs) && !fails(module, passed.toList())
        compiled += files
        compiledBy += module to files
        if (ok) passed += module
        val messages = if (bad.isNotEmpty()) bad.joinToString("\n") { "${it.path}:1:1: error: 가짜 오류" } else if (ok) "" else "e: 가짜 실패"
        return CompileResult(ok, if (ok) "OK" else "COMPILATION_ERROR", messages, 1, files.map { it.absolutePath },
            module, ":app".takeIf { module in derived }, literals = if (ok) files.mapNotNull(literals) else emptyList())
    }
    private val passed = CopyOnWriteArrayList<String>()
    override fun inOverlay(fqcn: String) = fqcn in overlay
    override fun callersOf(member: String, exclude: List<SourceId>, roots: List<SourceRoot>): List<SourceId> {
        callerRoots = roots
        return callers.map { it.observedSource().id }
    }
    override suspend fun clearOverlay(module: String) { cleared += module }
    @Volatile var kept: Map<String, String> = emptyMap()
    override fun matchesSource(file: SourceId) = kept[file.location]?.let { it == File(file.location).takeIf(File::isFile)?.readText() }
    @Volatile var built: Map<String, Long> = emptyMap()
    override suspend fun builtAt(module: String) = built[module]
    @Volatile var unbuilt: Set<String> = emptySet()
    override suspend fun hasGradleClass(module: String, fqcn: String) = fqcn !in unbuilt
    override suspend fun hasClass(module: String, fqcn: String) = fqcn !in unbuilt || fqcn in overlay
    override val warm = true
}

class FakeResourceValues(val apk: MutableMap<ResourceKey, String> = HashMap()) : ResourceValues {
    val over = HashMap<ResourceKey, String>()
    var putOk = true
    val puts = CopyOnWriteArrayList<Collection<ResourceKey>>()
    override var preparedAtMs: Long? = null
    val declared = CopyOnWriteArrayList<ResourceKey>()
    var declareOk = true
    val lookups = CopyOnWriteArrayList<List<ResourceKey>>()
    override suspend fun declare(file: ResourceFile, siblings: Collection<ResourceKey>, keys: Collection<ResourceKey>): Boolean {
        if (declareOk) declared += keys
        return declareOk
    }
    override suspend fun parse(file: ResourceFile, text: String): List<ResourceEntry>? = entriesOf(file, text)
    private fun entriesOf(file: ResourceFile, text: String): List<ResourceEntry>? {
        if ("<resources" !in text || "</resources>" !in text) return null
        val qualifier = File(file.path).parentFile.name.removePrefix("values").removePrefix("-")
        return Regex("""<(\w+) name="([^"]+)">([^<]*)</\1>""").findAll(text).map { ResourceEntry(ResourceKey(it.groupValues[1], it.groupValues[2], qualifier), it.groupValues[3]) }.toList()
    }
    override suspend fun lookup(keys: Collection<ResourceKey>): Map<ResourceKey, ResourceLookup> = keys.associateWith(::lookup).also { lookups += keys.toList() }
    private fun lookup(key: ResourceKey): ResourceLookup {
        (over[key] ?: apk[key])?.let { return ResourceLookup.Value(it) }
        return if ((over.keys + apk.keys).any { it.type == key.type && it.name == key.name }) ResourceLookup.NoConfig else ResourceLookup.NoName
    }
    override suspend fun put(file: ResourceFile, text: String, keys: Collection<ResourceKey>): Boolean {
        if (!putOk) return false
        val entries = entriesOf(file, text)!!.associate { it.key to it.value }
        keys.forEach { over[it] = entries.getValue(it) }
        puts += keys
        return true
    }
}

class FakeClock(start: Long = 10_000_000L, private val step: Long = 1) : Clock {
    private val now = AtomicLong(start)
    override fun nowMs(): Long = now.addAndGet(step)
}
