package prevue.application.port

import prevue.application.domain.model.ResourceLookup
import prevue.application.domain.model.ResourceKey
import prevue.application.domain.model.ResourceEntry
import java.io.File

interface ResourceValues {
    suspend fun ready(): Boolean = true
    fun parse(file: File, text: String): List<ResourceEntry>?
    fun lookup(key: ResourceKey): ResourceLookup
    fun put(file: File, text: String, keys: Collection<ResourceKey>): Boolean
}
