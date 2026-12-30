package prevue.infrastructure.controller.agent.verdict

import prevue.application.service.RenderWait.Assessment
import prevue.domain.model.CardView
import prevue.domain.model.FailureKind
import prevue.domain.model.RenderAssessment
import prevue.domain.model.ShowResult
import prevue.domain.model.WaitResult
import prevue.domain.model.WaitResult.TimedOut.Stage
import prevue.infrastructure.controller.http.mapper.imageFields
import prevue.infrastructure.controller.http.mapper.staleJson
import prevue.infrastructure.controller.http.mapper.toJson

internal fun WaitResult.reply(tab: Map<String, Any?>, detail: Boolean): Reply {
    val assessment = Assessment(this)
    return assessment.reply(answer(tab, detail, assessment.render))
}

internal fun ShowResult.reply(): Reply =
    Assessment(this).reply(toJson() + mapOf("board" to null, "previews" to emptyList<Any>()))

private fun Assessment.reply(body: Map<String, Any?>): Reply =
    judged(ok, mapOf("ok" to ok) + render.overall.imageFields() + (body - "ok"))

private fun WaitResult.answer(tab: Map<String, Any?>, detail: Boolean, render: RenderAssessment): Map<String, Any?> = when (this) {
    is WaitResult.BoardDone -> verdict() + tab + mapOf("cards" to cards.map { it.digest(detail, render) })
    is WaitResult.Single -> (last?.toJson() ?: emptyMap()) + mapOf("outcome" to Outcome.Single.name, "waitedMs" to waitedMs) + tab
    is WaitResult.CompileFailed ->
        failure.toJson() + mapOf("outcome" to Outcome.CompileFailed.name, "waitedMs" to waitedMs, "stale" to stale.staleJson()) + tab
    is WaitResult.TimedOut -> mapOf(
        "outcome" to Outcome.TimedOut.name, "failure" to FailureKind.TIMEOUT.name, "message" to guidance(),
        "waitedMs" to waitedMs, "stale" to stale.staleJson(),
    ) + (board?.let { mapOf("board" to it.toJson(render)) } ?: emptyMap()) + tab
}

private fun WaitResult.BoardDone.verdict(): Map<String, Any?> = buildMap {
    put("outcome", Outcome.BoardDone.name)
    interactiveCard?.takeIf { !complete }?.let {
        put("interactive", it)
        put("message", if (asidesEnded) othersNeedExit(it) else othersAreOld(it))
    }
    put("file", file.id.location)
    if (stale.isNotEmpty()) put("stale", stale.staleJson())
}

private fun WaitResult.TimedOut.guidance(): String = when {
    buildPending ->
        "Waited ${limitMs}ms for the build outputs to update — check that the build has finished, then call wait again. " +
            "If it keeps timing out, read stale.build's message · remedy"
    stage == Stage.COMPILE -> "The compile didn't read this save within ${limitMs}ms — if the watcher missed the save, call reload"
    stage == Stage.RECOMPILE -> "The latest save wasn't recompiled within ${limitMs}ms — call wait again"
    else -> "The board wasn't fully drawn within ${limitMs}ms — call wait again to keep waiting"
}

private fun othersAreOld(card: Int) =
    "Card $card is interactive (a person may be using it in the viewer), so the other cards are redrawn once input is quiet for a second — " +
        "the time ran out, so cards other than $card may still be images from before the save. " +
        "Call wait again to keep waiting. The rest are also drawn when the card is turned off (focus with index=$card and off=true)"

private fun othersNeedExit(card: Int) =
    "Card $card is interactive (a person may be using it in the viewer). The other cards were redrawn, but some couldn't be — " +
        "those have an image from before the save or no image, and waiting again won't draw them. " +
        "They are drawn when the card is turned off (focus with index=$card and off=true)"

private fun CardView.digest(detail: Boolean, render: RenderAssessment): Map<String, Any?> = buildMap {
    put("index", index)
    put("name", name)
    putAll(render.cards[index].imageFields())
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
