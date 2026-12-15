package prevue.infrastructure.source

import prevue.application.domain.model.FileMatch

internal object FilePolicy {
    fun match(candidates: List<String>, sourceRoots: List<String>): FileMatch {
        if (candidates.isEmpty()) return FileMatch.Unknown
        if (candidates.size == 1) return FileMatch.Path(candidates[0])
        val near = candidates.filter { candidate -> sourceRoots.any { candidate.startsWith("$it/") } }
        val pool = near.ifEmpty { candidates }
        return if (pool.size == 1) FileMatch.Path(pool[0]) else FileMatch.Ambiguous(pool)
    }
}
