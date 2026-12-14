package prevue.application.port

import prevue.application.domain.model.CompileResult
import java.io.File

interface Compiler {
    suspend fun compile(module: String, files: List<File>): CompileResult
    fun inOverlay(fqcn: String): Boolean
    fun callersOf(member: String, exclude: List<File>, roots: List<File>): List<File>
    suspend fun clearOverlay(module: String)
    suspend fun overlaid(path: String): Long?
    suspend fun builtAt(module: String): Long?
    suspend fun hasClass(module: String, fqcn: String): Boolean

    val warm: Boolean
    val overlayDir: File
}
