package prevue.infrastructure.controller.agent.verdict

import prevue.application.service.RenderWait.Assessment
import prevue.domain.model.CardView
import prevue.domain.model.FailureKind
import prevue.domain.model.RenderFact
import prevue.domain.model.RenderState
import prevue.domain.model.ShowResult
import prevue.domain.model.WaitResult
import prevue.infrastructure.controller.http.mapper.staleJson
import prevue.infrastructure.controller.http.mapper.toJson

internal fun WaitResult.reply(tab: Map<String, Any?>, detail: Boolean, includeAssessment: Boolean = false): Reply {
    val assessment = Assessment(this)
    val body = answer(tab, detail, assessment.takeIf { includeAssessment })
    return assessment.reply(ok, body, includeAssessment)
}

internal fun ShowResult.reply(includeAssessment: Boolean = false): Reply {
    val body = toJson() + mapOf("board" to null, "previews" to emptyList<Any>())
    return Assessment(this).reply(ok, if (ok) body + ("outcome" to Outcome.Done.name) else body, includeAssessment)
}

private fun Assessment.reply(httpOk: Boolean, body: Map<String, Any?>, includeAssessment: Boolean): Reply {
    val answer = if (includeAssessment) render.overall.fields() + body + ("ok" to ok) else body
    return Reply(if (httpOk) 200 else 422, answer, if (ok) DONE else FAILED)
}

private fun RenderFact.value(): Boolean? = when (this) {
    RenderFact.YES -> true
    RenderFact.NO -> false
    RenderFact.UNKNOWN -> null
}

private fun RenderState?.fields() = mapOf("rendered" to this?.rendered?.value(), "fresh" to this?.fresh?.value())

private fun Assessment?.card(index: Int, body: Map<String, Any?>): Map<String, Any?> =
    if (this == null) body else (body - "ok") + render.cards[index].fields()

private fun WaitResult.answer(tab: Map<String, Any?>, detail: Boolean, assessment: Assessment?): Map<String, Any?> = when (this) {
    is WaitResult.BoardDone -> verdict() + tab + mapOf("cards" to cards.map { assessment.card(it.index, it.digest(detail)) })
    is WaitResult.Single -> (last?.toJson() ?: emptyMap()) + mapOf("outcome" to Outcome.Single.name, "waitedMs" to waitedMs) + tab
    is WaitResult.CompileFailed ->
        failure.toJson() + mapOf("outcome" to Outcome.CompileFailed.name, "waitedMs" to waitedMs, "stale" to stale.staleJson()) + tab
    is WaitResult.TimedOut -> mapOf(
        "ok" to false, "outcome" to Outcome.TimedOut.name, "failure" to FailureKind.TIMEOUT.name, "message" to message,
        "waitedMs" to waitedMs, "stale" to stale.staleJson(),
    ) + (board?.let { mapOf("board" to it.toJson { card -> assessment.card(card.index, card.toJson()) }) } ?: emptyMap()) + tab
}

private fun WaitResult.BoardDone.verdict(): Map<String, Any?> = buildMap {
    put("ok", ok)
    put("outcome", Outcome.BoardDone.name)
    put("complete", complete)
    interactiveCard?.takeIf { !complete }?.let {
        put("interactive", it)
        put("message", if (asidesEnded) othersNeedExit(it) else othersAreOld(it))
    }
    put("file", file.id.location)
    if (stale.isNotEmpty()) put("stale", stale.staleJson())
}

private fun othersAreOld(card: Int) =
    "카드 $card 가 인터랙티브(사람이 뷰어에서 조작 중일 수 있다)라 다른 카드는 입력이 1초 잠잠할 때 옆 태스크로 다시 그린다 — " +
        "시간 안에 다 그리지 못해 카드 $card 말고는 저장 전 그림이 남아 있을 수 있다. 다시 wait 하면 이어서 기다리고, 조작이 끝나면(focus에 index=$card, off=true) 남은 것을 그린다"

private fun othersNeedExit(card: Int) =
    "카드 $card 가 인터랙티브(사람이 뷰어에서 조작 중일 수 있다)라 다른 카드를 옆 태스크로 다시 그렸지만 그리지 못한 카드가 남았다 — " +
        "그 카드는 저장 전 그림이거나 그림이 없고, 다시 wait 해도 그려지지 않는다. 조작이 끝나면(focus에 index=$card, off=true) 남은 것을 그린다"

internal fun CardView.digest(detail: Boolean): Map<String, Any?> = buildMap {
    put("index", index)
    put("name", name)
    put("ok", ok)
    params["name"]?.ifEmpty { null }?.let { put("label", it) }
    if (paramCount > 1) {
        put("paramIndex", paramIndex)
        put("paramCount", paramCount)
        paramLabel?.ifEmpty { null }?.let { put("paramLabel", it) }
    }
    if (ok != true) {
        failure?.let { put("failure", it.name) }
        message?.text?.ifEmpty { null }?.let { put("message", it) }
    }
    image?.let { put("image", it.absolutePath) }
    if (detail) {
        thumbnail?.let { put("thumb", it.absolutePath) }
        tree?.let { put("tree", it.absolutePath) }
    }
    put("changed", changed)
}
