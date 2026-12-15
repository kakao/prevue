package prevue.application.domain.model

@JvmInline
value class ResourceId(val location: String) : WatchedId

data class ResourceFile(val id: ResourceId, val path: String, val name: String)
