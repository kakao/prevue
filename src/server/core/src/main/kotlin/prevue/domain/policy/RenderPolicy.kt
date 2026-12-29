package prevue.domain.policy

import prevue.domain.model.CardResult
import prevue.domain.model.CardView
import prevue.domain.model.LastResult
import prevue.domain.model.ReloadResult
import prevue.domain.model.RenderAnswer
import prevue.domain.model.RenderAssessment
import prevue.domain.model.RenderFact
import prevue.domain.model.RenderFact.NO
import prevue.domain.model.RenderFact.UNKNOWN
import prevue.domain.model.RenderFact.YES
import prevue.domain.model.RenderGoal
import prevue.domain.model.RenderState
import prevue.domain.model.ShotResult
import prevue.domain.model.StaleReason
import prevue.domain.model.Status
import prevue.domain.model.WaitResult
import prevue.domain.model.missesSave

object RenderPolicy {
    fun achieved(goal: RenderGoal, actionSucceeded: Boolean, state: RenderState): Boolean = actionSucceeded && when (goal) {
        RenderGoal.INPUT_ONLY -> true
        RenderGoal.LATEST_IMAGE -> state.rendered == YES && state.fresh == YES
    }

    fun single(result: LastResult?): RenderAssessment =
        singleImage((result as? ShotResult)?.ok.fact(), result?.stale.orEmpty())

    fun last(status: Status): RenderAssessment {
        val result = status.last
        val shot = (result as? ShotResult)?.shot
        val card = if (shot?.out?.image == null) null else status.board?.cards?.firstOrNull {
            it.previewId == shot.out.preview.previewId && it.artifactRevision == shot.artifactRevision && it.image == shot.out.image
        }
        val reasons = if (card == null) result?.stale.orEmpty() + status.stale else status.stale
        return singleImage(shot?.ok.fact(), reasons, previous = card?.stale == true)
    }

    fun latest(assessment: RenderAssessment): RenderAnswer =
        RenderAnswer(achieved(RenderGoal.LATEST_IMAGE, actionSucceeded = true, state = assessment.overall), assessment)

    fun reload(result: ReloadResult): RenderAnswer = when (result) {
        is ReloadResult.Rendered -> latest(single(result.result))
        is ReloadResult.CompileFailed -> latest(single(result))
        is ReloadResult.ResourcesStale -> latest(singleImage(UNKNOWN, result.stale))
        is ReloadResult.NeedsGradleBuild -> latest(singleImage(UNKNOWN, result.stale))
        is ReloadResult.Unchanged -> RenderAnswer(true, single(null))
        ReloadResult.NothingShown -> latest(single(null))
    }

    fun card(result: CardResult, stale: Map<String, StaleReason>, previous: Boolean = false): RenderAssessment =
        singleImage((result as? CardResult.Completed)?.ok.fact(), stale, previous)

    fun waited(result: WaitResult): RenderAssessment = when (result) {
        is WaitResult.Single -> single(result.last)
        is WaitResult.BoardDone -> board(result.cards, result.stale)
        is WaitResult.CompileFailed -> singleImage(UNKNOWN, result.stale)
        is WaitResult.TimedOut -> {
            val partial = result.board
            if (partial == null || result.stale.buildPending) singleImage(UNKNOWN, result.stale)
            else board(partial.cards, result.stale)
        }
    }

    fun board(cards: List<CardView>, stale: Map<String, StaleReason>): RenderAssessment {
        val uncertain = stale.missesSave
        val states = cards.associate { it.index to image(it.ok.fact(), it.stale, uncertain) }
        val overall = RenderState(aggregate(states.values) { it.rendered }, aggregate(states.values) { it.fresh })
        return RenderAssessment(overall, stale, states)
    }

    private fun singleImage(rendered: RenderFact, stale: Map<String, StaleReason>, previous: Boolean = false): RenderAssessment =
        RenderAssessment(image(rendered, previous, stale.missesSave), stale)

    private fun Boolean?.fact(): RenderFact = when (this) {
        true -> YES
        false -> NO
        null -> UNKNOWN
    }

    private fun image(rendered: RenderFact, previous: Boolean, uncertain: Boolean): RenderState {
        val fresh = when {
            rendered != YES -> UNKNOWN
            previous -> NO
            uncertain -> UNKNOWN
            else -> YES
        }
        return RenderState(rendered, fresh)
    }

    private inline fun aggregate(states: Collection<RenderState>, value: (RenderState) -> RenderFact): RenderFact = when {
        states.any { value(it) == NO } -> NO
        states.isEmpty() || states.any { value(it) == UNKNOWN } -> UNKNOWN
        else -> YES
    }
}
