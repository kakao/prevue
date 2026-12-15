package prevue.application.domain.model


data class PreviewSpec(
    val fqn: String,
    val previewId: String,
    val params: Map<String, String>,
    val file: SourceId?,
    val index: Int,
    val methodParams: List<Map<String, String>> = emptyList(),
    val paramIndex: Int = 0,
    val paramCount: Int = 1,
    val paramLabel: String? = null,
    val appInsets: AppInsets? = null,
) {
    val functionName: String get() = fqn.substringAfterLast('.')
}
