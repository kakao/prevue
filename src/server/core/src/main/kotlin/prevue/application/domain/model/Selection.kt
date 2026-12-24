package prevue.application.domain.model

data class Selection(
    val ref: String,
    val file: String,
    val line: Int,
    val node: String?,
    val origin: SelectionOrigin?,
    val chain: List<String>,
    val userChain: List<String>,
    val bounds: Any?,
    val preview: PreviewSpec?,
    val image: String?,
    val tree: String?,
    val interactive: Boolean,
    val by: String,
    val at: String,
)

data class SelectionOrigin(val kind: ComposableOrigin, val module: String?)
