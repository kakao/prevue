package prevue.domain.model

data class RenderState(val rendered: Boolean?, val fresh: Boolean?)

data class RenderAssessment(
    val overall: RenderState,
    val stale: Map<String, StaleReason>,
    val cards: Map<Int, RenderState> = emptyMap(),
)

enum class RenderGoal { INPUT_ONLY, LATEST_IMAGE }
