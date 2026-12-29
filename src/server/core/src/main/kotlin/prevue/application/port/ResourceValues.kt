package prevue.application.port

import prevue.domain.model.ResourceFile
import prevue.domain.model.ResourceLookup
import prevue.domain.model.ResourceKey
import prevue.domain.model.ResourceEntry

interface ResourceValues {
    val preparedAtMs: Long?
    suspend fun ready(): Boolean = true
    suspend fun parse(file: ResourceFile, text: String): List<ResourceEntry>?
    suspend fun lookup(keys: Collection<ResourceKey>): Map<ResourceKey, ResourceLookup>
    suspend fun declare(file: ResourceFile, siblings: Collection<ResourceKey>, keys: Collection<ResourceKey>): Boolean
    suspend fun put(file: ResourceFile, text: String, keys: Collection<ResourceKey>): Boolean
}
