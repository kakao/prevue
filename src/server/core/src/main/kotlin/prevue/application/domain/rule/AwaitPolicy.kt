package prevue.application.domain.rule

import prevue.application.domain.model.SourceId

object AwaitPolicy {
    fun compiled(mtime: Long, compiled: Pair<Long, Long>?, openedAtMs: Long, requestedAtMs: Long): Boolean {
        val (seen, at) = compiled ?: return mtime <= openedAtMs
        return seen == mtime || (seen > mtime && at >= requestedAtMs)
    }

    fun shows(mtime: Long, seen: Long?, openedAtMs: Long): Boolean = seen == mtime || mtime <= openedAtMs

    fun failureApplies(failedFiles: Set<SourceId>, want: Set<SourceId>, failedAtMs: Long, openedAtMs: Long): Boolean =
        failedAtMs > openedAtMs || want.any { it in failedFiles }

    enum class Failure { NONE, STANDS, SUPERSEDED }

    fun failure(read: Map<SourceId, Long>, modifiedAt: (SourceId) -> Long?): Failure {
        val now = read.keys.associateWith(modifiedAt).filterValues { it != null }
        return when {
            read.isNotEmpty() && now.isEmpty() -> Failure.NONE
            now.all { (file, mtime) -> mtime == read[file] } -> Failure.STANDS
            else -> Failure.SUPERSEDED
        }
    }

    fun boardAnswered(allFresh: Boolean, interactive: Boolean): Boolean = allFresh || interactive
}
