package prevue.application.port

import prevue.application.domain.model.SourceId
import prevue.application.domain.model.CompileResult
import prevue.application.domain.model.SourceRoot

interface Compiler {
    suspend fun compileSources(module: String, files: List<SourceId>): CompileResult
    fun inOverlay(fqcn: String): Boolean
    fun callersOf(member: String, exclude: List<SourceId>, roots: List<SourceRoot>): List<SourceId>
    suspend fun clearOverlay(module: String)
    suspend fun overlaid(file: SourceId): Long?
    suspend fun builtAt(module: String): Long?
    suspend fun hasClass(module: String, fqcn: String): Boolean

    val warm: Boolean
    val overlayLocation: String
}
