package prevue.infrastructure.source

import java.io.File
import prevue.common.runCatchingCancellable

internal object GitHead {
    fun read(repo: File): String? {
        val head = headFile(repo) ?: return null
        val line = runCatchingCancellable { head.readText().trim() }.getOrNull() ?: return null
        return when {
            line.startsWith("ref: ") -> line.removePrefix("ref: ").removePrefix("refs/heads/")
            line.length >= 7 -> line.take(7)
            else -> null
        }
    }

    private fun headFile(repo: File): File? {
        var dir: File? = repo.absoluteFile
        while (dir != null) {
            val git = File(dir, ".git")
            if (git.isDirectory) return File(git, "HEAD").takeIf { it.isFile }
            if (git.isFile) {
                val target = runCatchingCancellable { git.readText().trim() }.getOrNull()?.removePrefix("gitdir: ") ?: return null
                return File(File(target).let { if (it.isAbsolute) it else File(dir, target) }, "HEAD").takeIf { it.isFile }
            }
            dir = dir.parentFile
        }
        return null
    }
}
