package prevue.server.fake

import prevue.domain.model.BuildOutput
import prevue.outbound.source.sourceRoot
import prevue.outbound.source.resourceRoot
import prevue.outbound.source.watchRoot
import prevue.outbound.bindings.SystemClocks
import prevue.common.MonotonicClock
import prevue.common.PrevueDispatchers
import java.io.File
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import prevue.domain.model.WorkspaceEvent
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import prevue.application.service.Workspace
import prevue.outbound.dump.ClasspathSpec
import prevue.outbound.dump.DumpPaths
import prevue.outbound.source.SourcePreviewRepository
import prevue.outbound.source.ValueDirs
import prevue.domain.model.Card
import prevue.domain.model.ModuleGraph
import prevue.domain.model.ModuleInfo
import prevue.domain.model.ModuleNode
import prevue.application.port.MemoryMeter
import prevue.application.port.PreviewRepository
import prevue.application.port.ResourceValues
import prevue.common.Clock
import java.net.BindException
import java.net.ServerSocket
import prevue.inbound.http.bindings.EntryHooks
import prevue.inbound.http.bindings.EntryPoints
import prevue.inbound.http.bindings.PrevueCheckout
import prevue.inbound.http.bindings.TargetRepo
import prevue.outbound.store.InMemoryWorkspaceStore
import prevue.application.port.WorkspaceStore

internal data class Served(val port: Int, val graph: TestGraph)

class Fixture(previews: Int = 3, resourceDir: String = "res", extraResources: List<String> = emptyList()) : AutoCloseable {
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
    val resRoot: File = File(root, "app/src/main/$resourceDir")
    fun valuesFile(text: String, dir: String = "values", name: String = "strings.xml"): File =
        File(resRoot, "$dir/$name").apply { parentFile.mkdirs(); writeText(text) }
    val graph = ModuleGraph(":app", listOf(
        ModuleNode(":lib", listOf(libRoot.sourceRoot()), listOf(BuildOutput(libOut.absolutePath))),
        ModuleNode(":app", listOf(srcRoot.sourceRoot()), listOf(BuildOutput(classes.absolutePath)),
            resRoots = listOf(resRoot.resourceRoot()) + extraResources.map { File(root, it).resourceRoot() }),
    ))

    init {
        for (d in listOf("a", "b")) File(srcRoot, "$d/Dup.kt").apply { parentFile.mkdirs(); writeText("package $d\n") }
    }
    internal val spec = ClasspathSpec(
        File(root, "dump.json"), ":app", "debug", "demo", "",
        DumpPaths(
            classPath = listOf(classes.invariantSeparatorsPath), projectClassPath = listOf(classes.invariantSeparatorsPath),
            compileClassPath = emptyList(), rClassJars = emptyList(), resourceDirs = emptyList(),
        ),
    )
    val renderer = FakePreviewRenderer(File(root, "out").apply { mkdirs() })
    val compiler = FakeCompiler(File(root, "overlay").apply { mkdirs() })

    private val module = ModuleInfo(root.absolutePath, spec.project, spec.variant, spec.kotlinModuleName, null, null)

    @Suppress("LongParameterList")
    internal fun graph(
        clock: Clock = FakeClock(), client: prevue.inbound.watcher.WatchClient? = null, scope: CoroutineScope = this.scope,
        resources: ResourceValues? = null, watchRoots: Boolean = true, quietMs: Long = prevue.application.service.QuietFill.QUIET_MS,
        hooks: EntryHooks = EntryHooks(0, prevue.inbound.http.controller.http.RequestAccess { ex, _ -> ex }), target: TargetRepo = TargetRepo(renderer.outDir), store: WorkspaceStore = InMemoryWorkspaceStore(),
        monotonic: MonotonicClock = SystemClocks.monotonic, memory: MemoryMeter = MemoryMeter { null },
        previews: PreviewRepository = SourcePreviewRepository(spec.classPath), dispatchers: PrevueDispatchers = realDispatchers,
    ): TestGraph {
        val ws = Workspace(module, clock, graph, if (watchRoots) (graph.roots.map { File(it.location) } + ValueDirs(graph).watched).map(File::watchRoot) else emptyList(), store, monotonic)
        val ports = TestPorts(renderer, renderer, renderer, compiler, previews,
            root, dispatchers, resources = resources, client = client, memory = memory)
        return testGraph(ports, ws, scope, PrevueCheckout(File(root, "viewer").apply { mkdirs() }), target, hooks, quietMs, clock, monotonic)
    }

    internal fun entryPoints(g: TestGraph): EntryPoints = g.entryPoints.also { openedEntryPoints += it }

    internal fun served(make: (EntryHooks) -> TestGraph = { graph(hooks = it) }): Served {
        var lost: BindException? = null
        repeat(5) {
            val port = ServerSocket(0).use { it.localPort }
            val g = make(EntryHooks(port, prevue.inbound.http.controller.http.RequestAccess { ex, _ -> ex }))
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
    state.awaitState("보드가 다 차기", timeoutMs) { s -> (s.board ?: error("보드 없음")).hasAllResults }
}

fun Workspace.onEvent(l: (WorkspaceEvent) -> Unit): () -> Unit {
    val job = CoroutineScope(Dispatchers.Unconfined).launch(start = CoroutineStart.UNDISPATCHED) { events.collect { l(it) } }
    return { job.cancel() }
}
