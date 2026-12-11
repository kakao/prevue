package prevue.daemon.fake

import prevue.infrastructure.bindings.SystemClocks
import prevue.application.port.MonotonicClock
import prevue.application.domain.model.Verbatim
import java.io.File
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import prevue.application.domain.model.WorkspaceEvent
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import prevue.application.service.Workspace
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.dump.DumpPaths
import prevue.infrastructure.render.RenderOutputs
import prevue.application.domain.model.Bitmap
import prevue.infrastructure.source.SourcePreviewRepository
import prevue.infrastructure.source.ValueDirs
import prevue.application.port.BuildChange
import prevue.application.port.BuildNotice
import prevue.application.domain.model.Card
import prevue.application.port.CompileResult
import prevue.application.port.FailureKind
import prevue.application.port.Frame
import prevue.application.port.LiteralTable
import prevue.application.port.LiveSession
import prevue.application.port.LiveSessionFactory
import prevue.application.domain.model.ModuleGraph
import prevue.application.domain.model.ModuleInfo
import prevue.application.domain.model.ModuleNode
import prevue.application.domain.model.PreviewSpec
import prevue.application.port.RenderOutput
import prevue.application.port.SourceChange
import prevue.application.port.BuildWatcher
import prevue.application.port.Compiler
import prevue.application.port.PreviewRenderer
import prevue.application.port.SourceWatcher
import prevue.application.port.ResourceEntry
import prevue.application.port.ResourceKey
import prevue.application.port.ResourceLookup
import prevue.application.port.ResourceValues
import prevue.application.port.Clock
import java.net.BindException
import java.net.ServerSocket
import prevue.infrastructure.bindings.EntryHooks
import prevue.infrastructure.bindings.EntryPoints
import prevue.infrastructure.bindings.PrevueCheckout
import prevue.infrastructure.bindings.TargetRepo
import prevue.infrastructure.store.InMemoryWorkspaceStore
import prevue.application.port.WorkspaceStore

class FakePreviewRenderer(override val outDir: File) : PreviewRenderer, LiveSessionFactory {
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
    override suspend fun show(p: PreviewSpec, ownLoader: Boolean): RenderOutput = render(p, ownLoader)

    val asides = CopyOnWriteArrayList<PreviewSpec>()
    @Volatile var asideGate: CountDownLatch? = null
    val asideEntered = Semaphore(0)
    val treeAsides = CopyOnWriteArrayList<PreviewSpec>()
    override suspend fun showAside(p: PreviewSpec, tree: Boolean): RenderOutput {
        val gate = asideGate
        asides += p
        if (tree) treeAsides += p
        asideEntered.release()
        gate?.let { check(it.await(5, TimeUnit.SECONDS)) { "asideGate가 안 풀렸다" } }
        asideThrows?.let { check(!it(p)) { "옆 태스크 예외 — ${p.previewId}" } }
        return asideFails?.takeIf { asideFailsIf(p) }?.let { output(p).copy(ok = false, failure = FailureKind.EXCEPTION, message = Verbatim(it)) } ?: output(p)
    }
    @Volatile var asideFails: String? = null
    @Volatile var asideFailsIf: (PreviewSpec) -> Boolean = { true }
    @Volatile var asideThrows: ((PreviewSpec) -> Boolean)? = null

    val copies = CopyOnWriteArrayList<Pair<String, String>>()
    override fun copyImage(out: RenderOutput, previewId: String): RenderOutput {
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

    private fun render(p: PreviewSpec, ownLoader: Boolean): RenderOutput {
        onShow?.invoke(p)
        shown += p
        if (ownLoader) ownLoaderShown += p
        showEntered.release()
        showGate?.let { check(it.await(5, TimeUnit.SECONDS)) { "showGate가 안 풀렸다" } }
        showThrows?.let { showThrows = null; throw it }
        showThrowsIf?.invoke(p)?.let { throw it }
        if (shown.size > holdAfter) check(hold.await(5, TimeUnit.SECONDS)) { "hold가 안 풀렸다" }
        exceptions.poll()?.let { return output(p).copy(ok = false, failure = FailureKind.EXCEPTION, message = Verbatim(it)) }
        failures.poll()?.let { return output(p).copy(ok = false, failure = it, message = Verbatim("가짜 $it")) }
        return output(p)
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

    inner class Session(preview: PreviewSpec, override val opened: RenderOutput) : LiveSession {
        override var preview: PreviewSpec = preview
            private set
        override fun resize(next: PreviewSpec, widthDp: Int, heightDp: Int): Boolean {
            if (resizeRefused) return false
            resized += next
            preview = next
            return true
        }
        override suspend fun touch(type: String, x: Int, y: Int) { touches += Triple(type, x, y); onTouch(type, x, y) }
        override fun type(text: String): String? = typeError
        override fun scroll(x: Int, y: Int, dx: Float, dy: Float): Boolean { scrolls += listOf(x.toFloat(), y.toFloat(), dx, dy); onScroll(dx, dy); return true }
        override fun tick(forceImage: Boolean, stepMs: Long?): Frame {
            ticks.incrementAndGet()
            tickSteps += stepMs
            tickThrows?.let { tickThrows = null; throw it }
            return frames.poll() ?: if (moving) Frame(true, false, Bitmap(1, 1, IntArray(1)), 0, 0, 0) else Frame(false, true, null, 0, 0, 0)
        }
        override suspend fun look(semantics: Boolean): LiveSession.Look {
            looks.incrementAndGet()
            onLook()
            val out = rerender(preview).let { rendered -> lookWidth?.let { rendered.copy(width = it) } ?: rendered }.let { o -> lookFails?.let { o.copy(ok = false, failure = FailureKind.EXCEPTION, message = Verbatim(it)) } ?: o }
            return LiveSession.Look(out, liveTree)
        }
        override fun lists(): List<prevue.application.domain.model.ListState> { probes.incrementAndGet(); return liveTree.states }
        override fun semantics(): List<prevue.application.domain.model.SemanticNode> { probes.incrementAndGet(); return liveTree.semantics }
        override suspend fun renderAt(ms: Long, frameMs: Long): RenderOutput = rerender(preview)
        override suspend fun close() {
            onClose()
            lifecycle += "close ${preview.previewId}"
            closes.incrementAndGet()
        }
    }

    private fun rerender(p: PreviewSpec): RenderOutput { rerenders.incrementAndGet(); return output(p) }
    @Volatile var onTouch: suspend (String, Int, Int) -> Unit = { _, _, _ -> }
    @Volatile var onLook: suspend () -> Unit = {}
    @Volatile var liveTree = prevue.application.domain.model.LiveTree(1080, 1920, emptyList())
    val looks = java.util.concurrent.atomic.AtomicInteger()
    val probes = java.util.concurrent.atomic.AtomicInteger()
    @Volatile var lookFails: String? = null
    @Volatile var lookWidth: Int? = null
    val scrolls = CopyOnWriteArrayList<List<Float>>()
    @Volatile var onScroll: (Float, Float) -> Unit = { _, _ -> }
    val touches = CopyOnWriteArrayList<Triple<String, Int, Int>>()
    @Volatile var typeError: String? = null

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
    override suspend fun written(out: RenderOutput): RenderOutput {
        if (writeParks == out.preview.previewId) {
            writeParks = null
            writeEntered.release()
            kotlinx.coroutines.awaitCancellation()
        }
        val (id, gate) = writeHold?.takeIf { it.first == out.preview.previewId } ?: return out
        writeHold = null
        writeEntered.release()
        check(gate.await(5, TimeUnit.SECONDS)) { "writeHold가 안 풀렸다" }
        return out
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

    override fun discard(out: RenderOutput) = RenderOutputs.discard(out)
    override fun lost(out: RenderOutput): Boolean = RenderOutputs.lost(out)

    override val bootstrapMs = 0L
    override val loaderGen = 0
    override val tasksOnLoader = 0
    override val outBytes = 0L
    override val outMaxBytes = 0L
    override val touchModeError: String? = null

    @Volatile var pixels: (PreviewSpec) -> Long? = { it.previewId.hashCode().toLong() }

    private fun output(p: PreviewSpec) = RenderOutput(
        ok = true, preview = p, image = File(outDir, "${p.previewId}-0.png").apply { createNewFile() }, tree = File(outDir, "${p.previewId}-0.viewinfo.json"),
        width = 100, height = 100, taskMs = 1, renderMs = 1, status = "SUCCESS", failure = null, message = null, freshLoader = false,
        pixels = pixels(p), reopensToResize = reopensToResize,
    )
}

class FakeCompiler(override val overlayDir: File) : Compiler {
    @Volatile var ok = true
    @Volatile var fails: (module: String, before: List<String>) -> Boolean = { _, _ -> false }
    val compiled = CopyOnWriteArrayList<List<File>>()
    val compiledBy = CopyOnWriteArrayList<Pair<String, List<File>>>()
    val cleared = CopyOnWriteArrayList<String>()
    @Volatile var overlay: Set<String> = emptySet()
    @Volatile var callers: List<File> = emptyList()
    @Volatile var callerRoots: List<File> = emptyList()
    @Volatile var derived: Set<String> = emptySet()
    @Volatile var literals: (File) -> LiteralTable? = { null }

    @Volatile var broken: Set<File> = emptySet()
    @Volatile var needs: Set<File> = emptySet()

    override suspend fun compile(module: String, files: List<File>): CompileResult {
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
    override fun callersOf(member: String, exclude: List<File>, roots: List<File>): List<File> { callerRoots = roots; return callers }
    override suspend fun clearOverlay(module: String) { cleared += module }
    @Volatile var kept: Map<String, Long> = emptyMap()
    override suspend fun overlaid(path: String) = kept[path]
    @Volatile var built: Map<String, Long> = emptyMap()
    override suspend fun builtAt(module: String) = built[module]
    @Volatile var unbuilt: Set<String> = emptySet()
    override suspend fun hasClass(module: String, fqcn: String) = fqcn !in unbuilt || fqcn in overlay
    override val warm = true
}

class FakeSourceWatcher : SourceWatcher {
    private val changes = MutableSharedFlow<SourceChange>()
    private val hotFiles = MutableStateFlow<() -> List<File>> { emptyList() }
    private val shownBy = MutableStateFlow<(File, Long) -> Boolean> { _, _ -> false }
    val hot: () -> List<File> get() = hotFiles.value
    val alreadyShown: (File, Long) -> Boolean get() = shownBy.value
    override fun changes(hot: () -> List<File>, alreadyShown: (File, Long) -> Boolean): Flow<SourceChange> {
        hotFiles.value = hot; shownBy.value = alreadyShown; return changes
    }
    override val stats: Map<String, Any?> = mapOf("files" to 1)
    fun fire(vararg files: File) = send(SourceChange(files.toList(), files.maxOf { it.lastModified() }, System.currentTimeMillis(), System.nanoTime()))
    fun fireStructure(created: List<File> = emptyList(), deleted: List<File> = emptyList()) =
        send(SourceChange(emptyList(), System.currentTimeMillis(), System.currentTimeMillis(), System.nanoTime(), created, deleted))
    private fun send(change: SourceChange) = runBlocking {
        changes.subscriptionCount.first { it > 0 }
        changes.emit(change)
    }
}

class FakeResourceValues(val apk: MutableMap<ResourceKey, String> = HashMap()) : ResourceValues {
    val over = HashMap<ResourceKey, String>()
    var putOk = true
    val puts = CopyOnWriteArrayList<Collection<ResourceKey>>()
    override fun parse(file: File, text: String): List<ResourceEntry>? {
        if ("<resources" !in text || "</resources>" !in text) return null
        val q = file.parentFile.name.removePrefix("values").removePrefix("-")
        return Regex("""<(\w+) name="([^"]+)">([^<]*)</\1>""").findAll(text).map { ResourceEntry(ResourceKey(it.groupValues[1], it.groupValues[2], q), it.groupValues[3]) }.toList()
    }
    override fun lookup(key: ResourceKey): ResourceLookup {
        (over[key] ?: apk[key])?.let { return ResourceLookup.Value(it) }
        return if ((over.keys + apk.keys).any { it.type == key.type && it.name == key.name }) ResourceLookup.NoConfig else ResourceLookup.NoName
    }
    override fun put(file: File, text: String, keys: Collection<ResourceKey>): Boolean {
        if (!putOk) return false
        val e = parse(file, text)!!.associate { it.key to it.value }
        keys.forEach { over[it] = e.getValue(it) }
        puts += keys
        return true
    }
}

class FakeBuildWatcher : BuildWatcher {
    private val notices = MutableSharedFlow<BuildNotice>()
    override fun changes(): Flow<BuildNotice> = notices
    override val stats: Map<String, Any?> = mapOf("watched" to 1)
    fun fire(change: BuildChange, done: Boolean) = runBlocking {
        notices.subscriptionCount.first { it > 0 }
        notices.emit(BuildNotice(change, done))
    }
}

class FakeClock(start: Long = 10_000_000L, private val step: Long = 1) : Clock {
    private val now = AtomicLong(start)
    override fun nowMs(): Long = now.addAndGet(step)
}

internal data class Served(val port: Int, val graph: TestGraph)

class Fixture(previews: Int = 3) : AutoCloseable {
    private val job = SupervisorJob()
    val scope = CoroutineScope(job + Dispatchers.Default)
    private val openedEntryPoints = CopyOnWriteArrayList<EntryPoints>()
    val root: File = Files.createTempDirectory("prevue-test").toFile().canonicalFile
    private val classes = File(root, "app/build/classes").apply { File(this, "META-INF").mkdirs(); File(this, "META-INF/app.kotlin_module").writeText("") }
    val srcRoot: File = File(root, "app/src/main/kotlin").apply { mkdirs() }
    val file: File = File(srcRoot, "demo/Cards.kt").apply {
        parentFile.mkdirs()
        writeText(buildString {
            appendLine("package demo")
            appendLine("import androidx.compose.ui.tooling.preview.Preview")
            repeat(previews) { appendLine("@Preview\nfun Card$it() {}") }
        })
    }
    val libRoot: File = File(root, "lib/src/main/kotlin").apply { mkdirs() }
    val libOut: File = File(root, "lib/build/classes").apply { mkdirs() }
    fun previewFile(name: String, n: Int = 2): File = File(srcRoot, "demo/$name.kt").apply {
        parentFile.mkdirs()
        writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\n" + (0 until n).joinToString("") { "@Preview\nfun $name$it() {}\n" })
    }
    val libFile: File by lazy { File(libRoot, "lib/Theme.kt").apply { parentFile.mkdirs(); writeText("package lib\nfun accent() = 1\n") } }
    val resRoot: File = File(root, "app/src/main/res")
    fun valuesFile(text: String, dir: String = "values", name: String = "strings.xml"): File =
        File(resRoot, "$dir/$name").apply { parentFile.mkdirs(); writeText(text) }
    val graph = ModuleGraph(":app", listOf(ModuleNode(":lib", listOf(libRoot), listOf(libOut)), ModuleNode(":app", listOf(srcRoot), listOf(classes), resRoots = listOf(resRoot))))

    init {
        for (d in listOf("a", "b")) File(srcRoot, "$d/Dup.kt").apply { parentFile.mkdirs(); writeText("package $d\n") }
    }
    internal val spec = ClasspathSpec(
        File(root, "dump.json"), ":app", "debug", "demo", "",
        DumpPaths(classPath = listOf(classes.path), projectClassPath = listOf(classes.path), compileClassPath = emptyList(), rClassJars = emptyList(), resourceDirs = emptyList()),
    )
    val renderer = FakePreviewRenderer(File(root, "out").apply { mkdirs() })
    val compiler = FakeCompiler(File(root, "overlay").apply { mkdirs() })

    private val module = ModuleInfo(root.absolutePath, spec.project, spec.variant, spec.kotlinModuleName, null, null)

    @Suppress("LongParameterList")
    internal fun graph(
        clock: Clock = FakeClock(), sources: SourceWatcher? = null, builds: BuildWatcher? = null, scope: CoroutineScope = this.scope,
        resources: ResourceValues? = null, watchRoots: Boolean = true, quietMs: Long = prevue.application.service.QuietFill.QUIET_MS,
        hooks: EntryHooks = EntryHooks(0), target: TargetRepo = TargetRepo(renderer.outDir), store: WorkspaceStore = InMemoryWorkspaceStore(),
        monotonic: MonotonicClock = SystemClocks.monotonic,
    ): TestGraph {
        val ws = Workspace(module, clock, graph, if (watchRoots) graph.roots + ValueDirs.of(graph.resRoots) else emptyList(), store, monotonic)
        val ports = TestPorts(renderer, renderer, compiler, SourcePreviewRepository(spec.classPath),
            root, realDispatchers, resources = resources, sources = sources, builds = builds)
        return testGraph(ports, ws, scope, PrevueCheckout(File(root, "viewer").apply { mkdirs() }), target, hooks, quietMs, clock, monotonic)
    }

    internal fun entryPoints(g: TestGraph): EntryPoints = g.entryPoints.also { openedEntryPoints += it }

    internal fun served(make: (EntryHooks) -> TestGraph = { graph(hooks = it) }): Served {
        var lost: BindException? = null
        repeat(5) {
            val port = ServerSocket(0).use { it.localPort }
            val g = make(EntryHooks(port))
            try { g.entryPoints.start() } catch (e: BindException) { lost = e; return@repeat }
            entryPoints(g)
            return Served(port, g)
        }
        throw checkNotNull(lost)
    }

    override fun close() {
        runBlocking {
            openedEntryPoints.forEach { it.stop() }
            scope.cancel()
            job.join()
        }
        root.deleteRecursively()
    }
}

fun Workspace.awaitBoardFilled(timeoutMs: Long = 5_000) {
    state.awaitState("보드가 다 차기", timeoutMs) { s -> (s.board ?: error("보드 없음")).let { b -> b.cards.all { it.fresh(b.gen) } } }
}

fun Workspace.onEvent(l: (WorkspaceEvent) -> Unit): () -> Unit {
    val job = CoroutineScope(Dispatchers.Unconfined).launch(start = CoroutineStart.UNDISPATCHED) { events.collect { l(it) } }
    return { job.cancel() }
}
