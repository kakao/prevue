package prevue.application.domain.rule

import java.io.File
import prevue.application.domain.model.isUnder

object AwaitPolicy {
    fun compiled(mtime: Long, compiled: Pair<Long, Long>?, openedAtMs: Long, requestedAtMs: Long): Boolean {
        val (seen, at) = compiled ?: return mtime <= openedAtMs
        return seen == mtime || (seen > mtime && at >= requestedAtMs)
    }

    fun shows(mtime: Long, seen: Long?, openedAtMs: Long): Boolean = seen == mtime || mtime <= openedAtMs

    fun failureApplies(failedFiles: List<String>, want: List<File>, failedAtMs: Long, openedAtMs: Long): Boolean =
        failedAtMs > openedAtMs || want.any { w -> failedFiles.any { File(it).canonicalPath == w.path } }

    fun boardAnswered(allFresh: Boolean, interactive: Boolean): Boolean = allFresh || interactive

    fun outside(files: List<File>, roots: List<File>): List<File> =
        files.filter { f -> roots.none { f.isUnder(it) } }
}
