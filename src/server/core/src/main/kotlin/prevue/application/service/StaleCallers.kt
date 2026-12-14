package prevue.application.service

import prevue.application.lang.MonotonicClock
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import java.io.File
import prevue.application.domain.model.CompileResult
import prevue.application.domain.model.FailureKind
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.RenderOutput
import prevue.application.domain.model.Work
import prevue.application.domain.model.lines
import prevue.application.domain.model.phrase
import prevue.application.domain.rule.CompileOrder
import prevue.application.domain.rule.ExpectActual
import prevue.application.domain.rule.FreshnessPolicy
import prevue.application.domain.rule.LinkagePolicy
import prevue.application.domain.rule.StaleReasons
import prevue.application.port.Compiler
import prevue.application.port.SourceFileRepository

@SingleIn(AppScope::class)
@Inject
class StaleCallers(
    private val monotonic: MonotonicClock,
    private val ws: Workspace,
    private val engine: Engine,
    private val compiler: Compiler,
    private val literals: LiteralPatches,
    private val sources: SourceFileRepository,
) {
    suspend fun compileAll(files: List<File>, before: Map<String, String?> = literals.read(files)): CompileResult {
        val (passed, failed) = CompileOrder.run(CompileOrder.groups(ws.graph, files), CompileResult::ok) { m, fs -> compiler.compile(m, fs) }
        val all = passed + failed
        val hint = failed.firstNotNullOfOrNull(CompileOrder::hint)
        val c = if (all.size == 1) all[0].copy(hint = hint) else CompileResult(failed.isEmpty(), failed.firstOrNull()?.exitCode ?: "OK",
            failed.joinToString("\n") { it.messages }, all.sumOf { it.ms }, all.flatMap { it.files }.distinct(), hint = hint,
            literals = all.flatMap { it.literals })
        if (c.ok) literals.compiled(c, before) else literals.failed(files, passed)
        return c
    }

    class Batch(val files: List<File>, val seen: Map<String, Long>, val result: CompileResult)

    suspend fun compileWithNew(ed: WorkspaceEditor, files: List<File>, before: Map<String, String?> = literals.read(files)): Batch {
        val (newer, built) = waiting(files)
        val fresh = holdExpectActual(ed, newer)
        ed.forgetNew(built)
        val seen = seen(files + fresh)
        val first = files + fresh
        val texts = before + literals.read(fresh)
        val c = compileAll(first, texts)
        if (c.ok) return done(ed, first, seen, c)
        val blamed = FreshnessPolicy.blamed(first.map { it.canonicalPath }, c.messages)
        val broken = fresh.filter { it.canonicalPath in blamed }
        ed.forgetNew(broken)
        val duplicated = FreshnessPolicy.duplicateIn(blamed - broken.map { it.canonicalPath }.toSet(), c.messages)
        if (broken.isEmpty() || (broken.size != blamed.size && !duplicated)) return Batch(first, seen, c)
        val rest = first - broken.toSet()
        val again = compileAll(rest, texts)
        return if (again.ok) done(ed, rest, seen, again) else Batch(first, seen, c)
    }

    suspend fun newWaiting(beside: List<File>): Boolean = waiting(beside).first.isNotEmpty()

    private suspend fun waiting(beside: List<File>): Pair<List<File>, List<File>> {
        ws.seedsNoted()
        val asked = beside.map { it.canonicalPath }.toSet()
        return ws.now.newFiles.filter { it !in asked }.map(::File).filter(sources::has)
            .partition { FreshnessPolicy.newerThanBuild(mtime(it), compiler.builtAt(ws.graph.ownerOf(it))) }
    }

    fun declaresExpectActual(f: File): Boolean = sources.read(f)?.let(ExpectActual::declares) == true

    fun holdExpectActual(ed: WorkspaceEditor, files: List<File>, texts: Map<String, String?> = emptyMap()): List<File> {
        val (held, code) = files.partition { (texts[it.absolutePath] ?: sources.read(it))?.let(ExpectActual::declares) == true }
        if (held.isEmpty()) return code
        val next = StaleReasons.expectActual(ws.nowInstant(), held)
        val why = ws.now.stale[StaleReasons.EXPECT_ACTUAL]?.let {
            next.copy(files = (it.files + next.files).distinctBy { f -> File(f).canonicalPath }, since = it.since)
        } ?: next
        ed.markStale(StaleReasons.EXPECT_ACTUAL, why)
        ed.markCompiled(seen(held))
        ed.forgetNew(held)
        return code
    }

    fun releaseHeld(ed: WorkspaceEditor, compiled: List<File>) {
        val held = ws.now.stale[StaleReasons.EXPECT_ACTUAL] ?: return
        val done = compiled.map { it.canonicalPath }.toSet()
        val left = held.files.filter { File(it).canonicalPath !in done }
        ed.markStale(StaleReasons.EXPECT_ACTUAL, if (left.isEmpty()) null else held.copy(files = left))
    }

    suspend fun behindBuild(): List<File> =
        sources.sourceFiles().map { it.canonicalFile }.groupBy { ws.graph.ownerOf(it) }.flatMap { (module, files) ->
            val built = compiler.builtAt(module) ?: return@flatMap emptyList()
            files.filter { f -> mtime(f).let { it > built && compiledFrom(f) != it } }
        }

    fun seen(files: List<File>): Map<String, Long> = files.associate { it.canonicalPath to mtime(it) }

    fun present(files: List<File>): List<File> = files.filter(sources::has)

    fun text(f: File): String? = sources.read(f)

    private fun mtime(f: File): Long = sources.modifiedAt(f) ?: 0L

    private suspend fun compiledFrom(f: File): Long? = ws.now.compiledMtime[f.path]?.first ?: compiler.overlaid(f.path)

    private suspend fun done(ed: WorkspaceEditor, batch: List<File>, seen: Map<String, Long>, c: CompileResult): Batch {
        ed.forgetNew(batch)
        val keys = batch.map { it.canonicalPath }.toSet()
        return Batch(batch, seen.filterKeys { it in keys }, c)
    }

    suspend fun drawnByGradle(f: File, previewClasses: () -> Collection<String>): Boolean {
        val module = ws.graph.ownerOf(f.canonicalFile)
        return compiler.builtAt(module) != null && previewClasses().all { compiler.hasClass(module, it) }
    }

    suspend fun dueOnOpen(f: File, previewClasses: () -> Collection<String>): Boolean {
        val c = f.canonicalFile
        val module = ws.graph.ownerOf(c)
        return c.path in ws.now.newFiles ||
            FreshnessPolicy.compileOnOpen(mtime(c), compiledFrom(c), compiler.builtAt(module)) {
                previewClasses().all { compiler.hasClass(module, it) }
            }
    }

    fun ours(out: RenderOutput): Boolean = LinkagePolicy.missingMember(out)?.let { (owner, _) -> compiler.inOverlay(owner) } == true

    suspend fun repair(ed: WorkspaceEditor, out: RenderOutput, p: PreviewSpec, changed: List<File>): RenderOutput {
        val (owner, member) = LinkagePolicy.missingMember(out) ?: return out
        if (!compiler.inOverlay(owner)) return out
        val scan = monotonic.nowNs()
        val callers = compiler.callersOf(member, changed, ws.graph.roots)
        val scanMs = monotonic.elapsedMs(scan)
        if (callers.isEmpty()) return out.copy(
            failure = FailureKind.LINKAGE,
            message = lines(phrase("linkage.noCallers", "member" to member), out.message),
        )
        val before = ws.now.work
        ed.update { it.copy(work = Work.Compiling(callers, "linkage")) }
        println("[prevue] 옛 호출자 ${callers.size}개를 ${scanMs}ms에 찾았다: ${callers.joinToString { it.name }}")
        val c = compileAll(changed + callers)
        ed.update { it.copy(work = before) }
        if (c.ok) engine.codeChanged()
        val names = callers.joinToString(", ") { it.name }
        val rerunGradle = phrase("linkage.rerunGradle")
        if (!c.ok) return out.copy(
            failure = FailureKind.LINKAGE,
            message = lines(phrase("linkage.compileFailed", "member" to member, "names" to names, "hint" to (c.hint ?: rerunGradle)), c.messages),
        )
        val again = engine.show(p, ws.now.interactive)
        if (again.ok) return again
        return again.copy(
            failure = FailureKind.LINKAGE,
            message = lines(phrase("linkage.persisted", "member" to member, "names" to names), again.message),
        )
    }
}
