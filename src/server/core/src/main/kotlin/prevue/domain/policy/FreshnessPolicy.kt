package prevue.domain.policy

object FreshnessPolicy {
    inline fun compileOnOpen(mtime: Long, compiled: Long?, builtAt: Long?, matches: Boolean? = null, classesBuilt: () -> Boolean = { true }): Boolean {
        if (matches != null) return !matches || !classesBuilt()
        if (compiled == mtime) return false
        return (builtAt != null && mtime > builtAt) || !classesBuilt()
    }

    fun newerThanBuild(mtime: Long, builtAt: Long?): Boolean = builtAt == null || mtime > builtAt

    // 외부: kotlinc가 선언이 겹친 컴파일을 이 문구들로 보고한다
    private val duplicateErrors = listOf("conflicting overloads", "overload resolution ambiguity", "redeclaration", "conflicting declarations")

    fun duplicateIn(paths: Collection<String>, messages: String): Boolean =
        messages.lineSequence().filter { ": error:" in it }.any { line ->
            val file = line.substringBefore(':')
            val text = line.substringAfter(": error:").trim().lowercase()
            paths.any { it == file || it.endsWith("/$file") } && duplicateErrors.any(text::startsWith)
        }

    fun firstError(paths: Collection<String>, messages: String): String? =
        messages.lineSequence().firstOrNull { ": error:" in it && blamed(paths, it).isNotEmpty() }

    fun blamed(paths: Collection<String>, messages: String): Set<String> {
        val at = messages.lineSequence().filter { ": error:" in it }.map { it.substringBefore(':') }.filter { it.isNotBlank() }.toSet()
        return paths.filter { p -> at.any { p == it || p.endsWith("/$it") } }.toSet()
    }
}
