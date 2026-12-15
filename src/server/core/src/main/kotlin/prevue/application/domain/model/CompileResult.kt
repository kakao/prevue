package prevue.application.domain.model

data class CompileResult(
    val ok: Boolean, val exitCode: String, val messages: String, val ms: Long, val files: List<String>,
    val module: String = "", val argsFrom: String? = null,
    val hint: Phrase? = null,
    val literals: List<LiteralTable> = emptyList(),
    val sourceIds: List<SourceId> = emptyList(),
) {
    companion object {
        const val LITERALS = "LITERALS"
        const val RESOURCES = "RESOURCES"
    }
}

data class LiteralTable(
    val file: String,
    val owner: String,
    val sites: List<LiteralSite>,
)

data class LiteralSite(
    val key: String,
    val offset: Int,
    val type: String,
    val composable: Boolean,
    val value: Any?,
)
