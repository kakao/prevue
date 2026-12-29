package prevue.application.service

import prevue.domain.model.BoardView
import prevue.domain.model.CardResult
import prevue.domain.model.LastResult
import prevue.domain.model.ReloadResult
import prevue.domain.model.RenderAssessment
import prevue.domain.model.RenderGoal
import prevue.domain.model.StaleReason
import prevue.domain.policy.RenderPolicy

data class RenderAnswer(val ok: Boolean, val assessment: RenderAssessment)

private fun RenderAssessment.latest(): RenderAnswer =
    RenderAnswer(RenderPolicy.achieved(RenderGoal.LATEST_IMAGE, actionSucceeded = true, state = overall), this)

fun LastResult.renderAnswer(current: Map<String, StaleReason> = emptyMap()): RenderAnswer =
    RenderPolicy.single(this, stale + current).latest()

fun ReloadResult.reloadAnswer(): RenderAnswer {
    val assessment = RenderPolicy.reload(this)
    return if (this is ReloadResult.Unchanged) RenderAnswer(true, assessment) else assessment.latest()
}

data class CardSnapshot(
    val result: CardResult,
    val stale: Map<String, StaleReason>,
    val previous: Boolean,
    val changed: Boolean?,
) {
    fun renderAnswer(): RenderAnswer = RenderPolicy.card(result, stale, previous).latest()
}

data class BoardSnapshot(val board: BoardView, val stale: Map<String, StaleReason>) {
    fun assessment(): RenderAssessment = RenderPolicy.board(board.cards, stale)
}
