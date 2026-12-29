package prevue.domain.model

data class ResourceId(val location: String, val folder: String) : WatchedId

data class ResourceFile(val id: ResourceId, val path: String, val name: String)
