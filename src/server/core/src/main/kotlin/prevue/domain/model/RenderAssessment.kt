package prevue.domain.model

enum class RenderFact { YES, NO, UNKNOWN }

data class RenderState(val rendered: RenderFact, val fresh: RenderFact) {
    init {
        require(fresh != RenderFact.YES || rendered == RenderFact.YES)
    }
}

data class RenderAssessment(
    val overall: RenderState,
    val stale: Map<String, StaleReason>,
    val cards: Map<Int, RenderState> = emptyMap(),
)

enum class RenderGoal { INPUT_ONLY, LATEST_IMAGE }
