package prevue.application.domain.rule

import prevue.application.domain.model.SourceFile
import prevue.application.domain.model.SourceId
import prevue.application.domain.model.Phrase
import prevue.application.domain.model.phrase
import prevue.application.domain.model.CompileResult
import prevue.application.domain.model.ModuleGraph

object CompileOrder {
    fun groups(graph: ModuleGraph, files: List<SourceFile>): List<Pair<String, List<SourceId>>> =
        files.distinctBy { it.id }.groupBy { it.module }.entries
            .sortedBy { graph.order(it.key) }
            .map { it.key to it.value.map { file -> file.id } }

    fun hint(failed: CompileResult): Phrase? = failed.argsFrom?.let { from ->
        val target = failed.files.firstOrNull() ?: "--module ${failed.module}"
        phrase("compile.borrowedArgs", "module" to failed.module, "from" to from, "target" to target)
    }

    inline fun <R> run(groups: List<Pair<String, List<SourceId>>>, ok: (R) -> Boolean, compile: (String, List<SourceId>) -> R): Pair<List<R>, List<R>> {
        val passed = ArrayList<R>()
        var pending = groups
        var failed = emptyList<R>()
        while (pending.isNotEmpty()) {
            val next = ArrayList<Pair<String, List<SourceId>>>()
            val fails = ArrayList<R>()
            for (g in pending) {
                val r = compile(g.first, g.second)
                if (ok(r)) passed += r else { next += g; fails += r }
            }
            failed = fails
            if (next.size == pending.size) break
            pending = next
        }
        return passed to failed
    }
}
