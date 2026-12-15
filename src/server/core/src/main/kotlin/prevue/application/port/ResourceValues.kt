package prevue.application.port

import prevue.application.domain.model.ResourceFile
import prevue.application.domain.model.ResourceLookup
import prevue.application.domain.model.ResourceKey
import prevue.application.domain.model.ResourceEntry

interface ResourceValues {
    suspend fun ready(): Boolean = true
    fun parse(file: ResourceFile, text: String): List<ResourceEntry>?
    fun lookup(key: ResourceKey): ResourceLookup
    fun put(file: ResourceFile, text: String, keys: Collection<ResourceKey>): Boolean
}
