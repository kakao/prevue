package prevue.application.domain.model

sealed interface WatchedId

@JvmInline
value class SourceId(val location: String) : WatchedId

data class SourceFile(
    val id: SourceId,
    val name: String,
    val nameWithoutExtension: String,
    val module: String,
    val hosted: Boolean,
    val kotlin: Boolean,
    val sourceSet: String? = null,
    val watched: Boolean = false,
)
