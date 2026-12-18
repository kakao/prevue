package prevue.application.domain.model

sealed interface Work {
    val by: String

    data class Compiling(val files: List<SourceFile>, override val by: String) : Work
    data class Rendering(val preview: PreviewSpec, override val by: String) : Work
}

data class BoardFill(val since: Long, val ms: Long, val cards: Int)
