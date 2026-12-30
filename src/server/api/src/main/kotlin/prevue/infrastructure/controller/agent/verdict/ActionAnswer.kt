package prevue.infrastructure.controller.agent.verdict

import prevue.domain.model.ActionAssessment
import prevue.domain.model.ActionOutcome
import prevue.domain.model.InputDelivery
import prevue.application.service.LivePreview
import prevue.domain.model.ActionResult
import prevue.domain.model.FocusResult
import prevue.domain.model.Miss
import prevue.domain.model.RenderFact
import prevue.domain.model.ScrollResult
import prevue.domain.model.TouchResult
import prevue.domain.model.TypeResult
import prevue.infrastructure.controller.http.mapper.status
import prevue.infrastructure.controller.http.mapper.toJson

internal fun ActionResult.assessedReply(): Reply {
    val assessment = LivePreview.assess(this)
    val details = when (this) {
        is FocusResult -> toJson()
        is TouchResult -> toJson()
        is ScrollResult -> toJson()
        is TypeResult.InputFailed -> toJson() + ("error" to why)
        is TypeResult -> toJson()
    }
    val body = details + assessment.fields()
    val miss = when (this) {
        is TouchResult.Missed -> miss
        is ScrollResult.Missed -> miss
        else -> null
    }
    if (miss != null) return Reply(miss.status(), body, if (miss is Miss.Choose) CHOOSE else FAILED)
    val status = when {
        assessment.ok -> 200
        this is ScrollResult.Settled && target == ActionOutcome.FAILED -> 404
        else -> 422
    }
    return Reply(status, body)
}

private fun ActionAssessment.fields() = mapOf(
    "ok" to ok,
    "inputSent" to when (delivery) {
        InputDelivery.SENT -> true
        InputDelivery.NOT_SENT -> false
        InputDelivery.UNKNOWN, InputDelivery.NOT_REQUIRED -> null
    },
    "actionSucceeded" to when (action) {
        ActionOutcome.SUCCEEDED -> true
        ActionOutcome.FAILED -> false
        ActionOutcome.UNKNOWN -> null
    },
    "rendered" to render.overall.rendered.toBooleanOrNull(),
    "fresh" to render.overall.fresh.toBooleanOrNull(),
)

private fun RenderFact.toBooleanOrNull(): Boolean? = when (this) {
    RenderFact.YES -> true
    RenderFact.NO -> false
    RenderFact.UNKNOWN -> null
}
