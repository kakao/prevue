package prevue.application.domain.model

data class StaleReason(
    val files: List<String>,
    val what: Phrase,
    val remedy: Phrase,
    val since: String,
    val message: Phrase? = null,
    val pending: Boolean = false,
    val missesSave: Boolean = false,
)

val Map<String, StaleReason>.missesSave: Boolean get() = values.any { it.missesSave }
