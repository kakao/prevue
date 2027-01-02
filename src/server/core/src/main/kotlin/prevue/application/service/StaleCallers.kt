package prevue.application.service

import prevue.common.MonotonicClock
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import prevue.domain.model.SourceId
import prevue.domain.model.WatchedId
import prevue.domain.model.CompileResult
import prevue.domain.model.FailureKind
import prevue.domain.model.PreviewSpec
import prevue.domain.model.RenderOutput
import prevue.domain.model.ReloadResult
import prevue.domain.model.Work
import prevue.domain.model.lines
import prevue.domain.model.phrase
import prevue.domain.policy.CompileOrder
import prevue.domain.policy.ExpectActual
import prevue.domain.policy.FreshnessPolicy
import prevue.domain.policy.LinkagePolicy
import prevue.domain.policy.StaleReasons
import prevue.application.port.Compiler
import prevue.application.port.SourceFileRepository
import prevue.application.port.PendingRender

@SingleIn(AppScope::class)
@Inject
internal class StaleCallers(
    private val monotonic: MonotonicClock,
    private val ws: Workspace,
    private val engine: Engine,
    private val compiler: Compiler,
    private val literals: LiteralPatches,
    private val sources: SourceFileRepository,
) {
    suspend fun compileAll(files: List<SourceId>, before: Map<SourceId, String?> = literals.read(files)): CompileResult {
        val groups = CompileOrder.groups(ws.graph, files.map(sources::source))
        val (passed, failed) = CompileOrder.run(groups, CompileResult::ok) { module, sources ->
            compiler.compileSources(module, sources)
        }
        val all = passed + failed
        val hint = failed.firstNotNullOfOrNull(CompileOrder::hint)
        val c = if (all.size == 1) all[0].copy(hint = hint) else CompileResult(failed.isEmpty(), failed.firstOrNull()?.exitCode ?: "OK",
            failed.joinToString("\n") { it.messages }, all.sumOf { it.ms }, all.flatMap { it.files }.distinct(), hint = hint,
            literals = all.flatMap { it.literals }, sourceIds = all.flatMap { it.sourceIds }.distinct())
        if (c.ok) literals.compiled(c, before) else literals.failed(files, passed)
        return c
    }

    class Batch(val files: List<SourceId>, val seen: Map<WatchedId, Long>, val result: CompileResult, val unresolved: Unresolved? = null) {
        val read: Map<SourceId, Long> get() = files.associateWith { seen[it] ?: 0L }
    }

    class Unresolved(val read: Map<SourceId, Long>, val result: CompileResult)

    suspend fun compileWithNew(ed: WorkspaceEditor, files: List<SourceId>, before: Map<SourceId, String?> = literals.read(files)): Batch {
        val (newer, built) = waiting(files)
        val fresh = holdExpectActual(ed, newer)
        ed.resolveSources(built)
        val again = failedBefore(ed).filter { it !in files && it !in fresh }
        val added = fresh + again
        val first = files + added
        val seen = seen(first)
        val texts = before + literals.read(added)
        val c = compileAll(first, texts)
        if (c.ok) return done(ed, first, seen, c)
        val blamed = FreshnessPolicy.blamed(first.map { it.location }, c.messages)
        val broken = added.filter { it.location in blamed }
        ed.forgetNew(broken)
        val duplicated = FreshnessPolicy.duplicateIn(blamed - broken.map { it.location }.toSet(), c.messages)
        if (broken.isEmpty() || (broken.size != blamed.size && !duplicated)) return failed(ed, first, seen, c)
        val rest = first - broken.toSet()
        val second = compileAll(rest, texts)
        if (!second.ok) return failed(ed, first, seen, c)
        val seeds = ws.now.seedFiles
        val left = broken.filter { it in again || it in seeds }
        if (left.isEmpty()) return done(ed, rest, seen, second)
        val paths = left.map { it.location }
        val failure = c.copy(files = paths, sourceIds = left)
        val error = FreshnessPolicy.firstError(paths, c.messages) ?: c.messages
        ed.markFailed(left, StaleReasons.compileFailed(ws.nowInstant(), paths, error, c.hint))
        return done(ed, rest, seen, second, Unresolved(left.associateWith { seen[it] ?: 0L }, failure))
    }

    private fun failed(ed: WorkspaceEditor, files: List<SourceId>, seen: Map<WatchedId, Long>, result: CompileResult): Batch {
        ed.markFailed(files, StaleReasons.compileFailed(ws.nowInstant(), files.map { it.location }, result.messages, result.hint))
        return Batch(files, seen, result)
    }

    private suspend fun failedBefore(ed: WorkspaceEditor): List<SourceId> {
        val (waiting, gone) = ws.now.failedSources.partition { file ->
            sources.modifiedAt(file) != null && needsBuild(file)
        }
        if (gone.isNotEmpty()) ed.resolveSources(gone)
        return waiting
    }

    fun failedLast(file: SourceId): Boolean = file in ws.now.failedSources

    fun failedSources(): List<SourceId> = present(ws.now.failedSources.toList())

    fun recordUnresolved(ed: WorkspaceEditor, left: Unresolved, preview: PreviewSpec, by: String, atMs: Long) {
        val result = left.result
        val failed = ReloadResult.CompileFailed(preview, result, ws.now.stale, result.ms, by, timing = null, read = left.read)
        ed.update { it.copy(lastCompileFailure = failed, lastCompileFailureAtMs = atMs) }
    }

    suspend fun newWaiting(beside: List<SourceId>): Boolean = waiting(beside).first.isNotEmpty()

    private suspend fun waiting(beside: List<SourceId>): Pair<List<SourceId>, List<SourceId>> {
        ws.seedsNoted()
        val asked = beside.toSet()
        return ws.now.newFiles.filter { it !in asked }.filter { sources.modifiedAt(it) != null }
            .partition { needsBuild(it) }
    }

    private suspend fun needsBuild(file: SourceId): Boolean =
        compiler.matchesSource(file)?.not() ?: FreshnessPolicy.newerThanBuild(mtime(file), compiler.builtAt(sources.source(file).module))

    fun declaresExpectActual(f: SourceId): Boolean = sources.read(f)?.let(ExpectActual::declares) == true

    fun holdExpectActual(ed: WorkspaceEditor, files: List<SourceId>, texts: Map<SourceId, String?> = emptyMap()): List<SourceId> {
        val (held, code) = files.partition { (texts[it] ?: sources.read(it))?.let(ExpectActual::declares) == true }
        if (held.isNotEmpty()) holdDeclared(ed, held)
        return code
    }

    fun holdDeclared(ed: WorkspaceEditor, held: List<SourceId>) {
        val next = StaleReasons.expectActual(ws.nowInstant(), held.map { it.location })
        val why = ws.now.stale[StaleReasons.EXPECT_ACTUAL]?.let {
            next.copy(files = (it.files + next.files).distinct(), since = it.since)
        } ?: next
        ed.markStale(StaleReasons.EXPECT_ACTUAL, why)
        ed.markCompiled(seen(held))
        ed.resolveSources(held)
    }

    fun releaseHeld(ed: WorkspaceEditor, compiled: List<SourceId>) {
        val held = ws.now.stale[StaleReasons.EXPECT_ACTUAL] ?: return
        val done = compiled.map { it.location }.toSet()
        val left = held.files.filter { it !in done }
        ed.markStale(StaleReasons.EXPECT_ACTUAL, if (left.isEmpty()) null else held.copy(files = left))
    }

    suspend fun behindBuild(): List<SourceId> =
        sources.sourceFiles().groupBy { it.module }.flatMap { (module, files) ->
            val built = compiler.builtAt(module) ?: return@flatMap emptyList()
            files.map { it.id }.filter { id ->
                val modified = sources.modifiedAt(id) ?: return@filter false
                compiler.matchesSource(id)?.not() ?: (modified > built && ws.now.compiledMtime[id]?.first != modified)
            }
        }

    fun seen(files: List<SourceId>): Map<WatchedId, Long> = files.associate { it to mtime(it) }

    fun present(files: List<SourceId>): List<SourceId> = files.filter { sources.modifiedAt(it) != null }

    fun text(f: SourceId): String? = sources.read(f)

    fun projectSource(path: String): SourceId = sources.requireProjectSource(path)

    fun sourcesOf(ids: List<SourceId>) = ids.map(sources::source)

    private fun mtime(f: SourceId): Long = sources.modifiedAt(f) ?: 0L

    private suspend fun done(ed: WorkspaceEditor, batch: List<SourceId>, seen: Map<WatchedId, Long>, c: CompileResult, left: Unresolved? = null): Batch {
        ed.resolveSources(batch)
        val keys: Set<WatchedId> = batch.toSet() + left?.read?.keys.orEmpty()
        return Batch(batch, seen.filterKeys { it in keys }, c, left)
    }

    suspend fun missingGradleClass(source: SourceId, previewClasses: Collection<String>): Boolean {
        val module = sources.source(source).module
        return previewClasses.any { !compiler.hasGradleClass(module, it) }
    }

    suspend fun drawnByGradle(f: SourceId, previewClasses: () -> Collection<String>): Boolean {
        val module = sources.source(f).module
        return compiler.builtAt(module) != null && previewClasses().all { compiler.hasClass(module, it) }
    }

    suspend fun dueOnOpen(f: SourceId, previewClasses: () -> Collection<String>): Boolean {
        val module = sources.source(f).module
        return f in ws.now.newFiles ||
            FreshnessPolicy.compileOnOpen(mtime(f), ws.now.compiledMtime[f]?.first, compiler.builtAt(module), compiler.matchesSource(f)) {
                previewClasses().all { compiler.hasClass(module, it) }
            }
    }

    fun ours(out: RenderOutput): Boolean = LinkagePolicy.missingMember(out)?.let { (owner, _) -> compiler.inOverlay(owner) } == true

    suspend fun repair(ed: WorkspaceEditor, pending: PendingRender, p: PreviewSpec, changed: List<SourceId>): PendingRender {
        val (owner, member) = LinkagePolicy.missingMember(pending.out) ?: return pending
        if (!compiler.inOverlay(owner)) return pending
        val scan = monotonic.nowNs()
        val candidates = compiler.callersOf(member, changed, ws.graph.roots)
        val scanMs = monotonic.elapsedMs(scan)
        if (candidates.isEmpty()) return pending.changed {
            it.copy(failure = FailureKind.LINKAGE, message = lines(phrase("linkage.noCallers", "member" to member), it.message))
        }
        val callers = holdExpectActual(ed, candidates)
        if (callers.isEmpty()) return pending.changed {
            it.copy(failure = FailureKind.LINKAGE, message = phrase("stale.expectActual.remedy"))
        }
        val before = ws.now.work
        ed.update { it.copy(work = Work.Compiling(sourcesOf(callers), "linkage")) }
        println("[prevue] 옛 호출자 ${callers.size}개를 ${scanMs}ms에 찾았다: ${sourcesOf(callers).joinToString { it.name }}")
        val c = compileAll(changed + callers)
        ed.update { it.copy(work = before) }
        if (c.ok) engine.codeChanged()
        val names = sourcesOf(callers).joinToString(", ") { it.name }
        val rerunGradle = phrase("linkage.rerunGradle")
        if (!c.ok) return pending.changed {
            it.copy(
                failure = FailureKind.LINKAGE,
                message = lines(phrase("linkage.compileFailed", "member" to member, "names" to names, "hint" to (c.hint ?: rerunGradle)), c.messages),
            )
        }
        val again = engine.show(p, ws.now.interactive)
        if (again.out.ok) return again
        return again.changed {
            it.copy(failure = FailureKind.LINKAGE, message = lines(phrase("linkage.persisted", "member" to member, "names" to names), it.message))
        }
    }
}
