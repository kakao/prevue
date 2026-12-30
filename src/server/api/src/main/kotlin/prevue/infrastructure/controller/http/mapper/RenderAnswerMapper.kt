package prevue.infrastructure.controller.http.mapper

import prevue.domain.model.RenderAnswer
import prevue.application.service.HotReload.Companion.reloadAnswer
import prevue.application.service.LivePreview.Companion.renderAnswer
import prevue.domain.model.ReloadResult
import prevue.domain.model.RenderFact
import prevue.domain.model.RenderState
import prevue.domain.model.ShowResult

private fun RenderFact.value(): Boolean? = when (this) {
    RenderFact.YES -> true
    RenderFact.NO -> false
    RenderFact.UNKNOWN -> null
}

internal fun RenderState?.imageFields(): Map<String, Boolean?> =
    mapOf("rendered" to this?.rendered?.value(), "fresh" to this?.fresh?.value())

internal fun RenderAnswer.fields(): Map<String, Any?> =
    mapOf("ok" to ok, "stale" to assessment.stale.staleJson()) + assessment.overall.imageFields()

internal fun ShowResult.assessedJson(): Map<String, Any?> = toJson() + renderAnswer().fields()

internal fun ReloadResult.assessedJson(): Map<String, Any?> = toJson() + reloadAnswer().fields()
