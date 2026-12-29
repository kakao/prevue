package prevue.domain.policy

import prevue.domain.model.CardResult
import prevue.domain.model.CardView
import prevue.domain.model.LastResult
import prevue.domain.model.RenderAssessment
import prevue.domain.model.RenderGoal
import prevue.domain.model.RenderState
import prevue.domain.model.ShotResult
import prevue.domain.model.StaleReason
import prevue.domain.model.WaitResult
import prevue.domain.model.missesSave

object RenderPolicy {
    fun achieved(goal: RenderGoal, actionSucceeded: Boolean, state: RenderState): Boolean = actionSucceeded && when (goal) {
        RenderGoal.INPUT_ONLY -> true
        RenderGoal.LATEST_IMAGE -> state.rendered == true && state.fresh == true
    }

    fun single(result: LastResult?): RenderAssessment {
        val stale = result?.stale.orEmpty()
        return RenderAssessment(image((result as? ShotResult)?.ok, previous = false, uncertain = stale.missesSave), stale)
    }

    fun card(result: CardResult, stale: Map<String, StaleReason>): RenderAssessment =
        RenderAssessment(image((result as? CardResult.Completed)?.ok, previous = false, uncertain = stale.missesSave), stale)

    fun waited(result: WaitResult): RenderAssessment = when (result) {
        is WaitResult.Single -> single(result.last)
        is WaitResult.BoardDone -> board(result.cards, result.stale)
        is WaitResult.CompileFailed, is WaitResult.TimedOut -> RenderAssessment(RenderState(null, null), result.stale)
    }

    fun board(cards: List<CardView>, stale: Map<String, StaleReason>): RenderAssessment {
        val uncertain = stale.missesSave
        val states = cards.associate { it.index to image(it.ok, it.stale, uncertain) }
        val overall = RenderState(aggregate(states.values) { it.rendered }, aggregate(states.values) { it.fresh })
        return RenderAssessment(overall, stale, states)
    }

    private fun image(rendered: Boolean?, previous: Boolean, uncertain: Boolean): RenderState {
        val fresh = when {
            rendered != true -> null
            previous -> false
            uncertain -> null
            else -> true
        }
        return RenderState(rendered, fresh)
    }

    private inline fun aggregate(states: Collection<RenderState>, value: (RenderState) -> Boolean?): Boolean? {
        var unknown = states.isEmpty()
        for (state in states) {
            when (value(state)) {
                false -> return false
                null -> unknown = true
                true -> Unit
            }
        }
        return if (unknown) null else true
    }
}
