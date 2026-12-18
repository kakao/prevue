package prevue.application.domain.model

data class ObservedSource(val id: SourceId, val path: String, val name: String)

class SourceChange(
    val files: List<ObservedSource>, val mtimeMs: Long, val firedMs: Long, val firedNs: Long,
    val created: List<ObservedSource> = emptyList(),
    val deleted: List<ObservedSource> = emptyList(),
)
