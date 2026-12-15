package prevue.application.port

import prevue.application.domain.model.ObservedSource
import prevue.application.domain.model.SourceId
import prevue.application.domain.model.SourceFile
import prevue.application.domain.model.ResourceFile
import prevue.application.domain.model.ResourceId
import prevue.application.domain.model.SourceIndex
import prevue.application.domain.model.FileMatch

interface SourceFileRepository {
    fun find(path: String): SourceId?
    fun isPathTarget(target: String): Boolean
    fun identify(path: String): SourceId
    fun source(id: SourceId): SourceFile
    fun index(): SourceIndex?
    fun candidates(fileName: String): List<String>
    fun resolve(fileName: String): FileMatch
    suspend fun sourceFiles(): List<SourceFile>
    fun update(created: List<ObservedSource>, deleted: List<ObservedSource>): Boolean
    fun read(id: SourceId): String?
    fun modifiedAt(id: SourceId): Long?
    fun resource(path: String, id: ResourceId? = null): ResourceFile?
    fun read(resource: ResourceFile): String?
    fun modifiedAt(resource: ResourceFile): Long?
    fun valueFiles(): List<ResourceFile>
}
