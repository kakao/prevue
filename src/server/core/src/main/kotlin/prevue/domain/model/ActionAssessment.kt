package prevue.domain.model

enum class InputDelivery { SENT, NOT_SENT, UNKNOWN, NOT_REQUIRED }

enum class ActionOutcome { SUCCEEDED, FAILED, UNKNOWN }

data class ActionAssessment(
    val delivery: InputDelivery,
    val action: ActionOutcome,
    val render: RenderAssessment,
    val ok: Boolean,
)
