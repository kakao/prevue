package prevue.application.port

import java.io.File
import prevue.application.domain.model.SourceIndex

interface SourceFileRepository {
    fun index(): SourceIndex?
    fun candidates(fileName: String): List<String>
    val sourceRoots: List<String>
    suspend fun sourceFiles(): List<File>
    fun update(created: List<File>, deleted: List<File>): Boolean
    fun read(file: File): String?
    fun modifiedAt(file: File): Long?
    fun has(file: File): Boolean = modifiedAt(file) != null
    fun valueFiles(resRoots: List<File>): List<File>
}
