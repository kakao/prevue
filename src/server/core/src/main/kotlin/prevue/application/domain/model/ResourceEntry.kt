package prevue.application.domain.model

data class ResourceKey(val type: String, val name: String, val qualifiers: String)

data class ResourceEntry(val key: ResourceKey, val value: String)

sealed interface ResourceLookup {
    data object NoName : ResourceLookup
    data object NoConfig : ResourceLookup
    data class Value(val value: String) : ResourceLookup
}
