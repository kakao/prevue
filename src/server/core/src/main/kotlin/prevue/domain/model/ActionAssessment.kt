package prevue.domain.model

data class ActionAssessment(
    val inputSent: Boolean?,
    val actionSucceeded: Boolean?,
    val render: RenderAssessment,
    val ok: Boolean,
)
