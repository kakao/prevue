package prevue.domain.policy

import prevue.domain.model.ActionAssessment
import prevue.domain.model.ActionResult
import prevue.domain.model.FocusResult
import prevue.domain.model.Miss
import prevue.domain.model.RenderGoal
import prevue.domain.model.ScrollResult
import prevue.domain.model.ShowResult
import prevue.domain.model.TouchResult
import prevue.domain.model.TypeResult

object ActionPolicy {
    fun assess(result: ActionResult): ActionAssessment = when (result) {
        is FocusResult.On -> assess(null, true, result.result)
        is FocusResult.Off -> assess(null, true)
        is TouchResult.Sent -> assess(true, true)
        is TouchResult.Missed, is TypeResult.NoField -> assess(false, false)
        is TouchResult.Settled -> assess(result.inputSent, result.inputSent, result.result)
        is TypeResult.Settled -> assess(result.inputSent, result.inputSent, result.result)
        is ScrollResult.Missed -> assess(if (result.miss is Miss.Broken) null else false, false)
        is ScrollResult.Settled -> {
            val reached = when {
                !result.sought -> result.inputSent
                result.found != null -> true
                result.result.ok -> false
                else -> null
            }
            assess(result.inputSent, reached, result.result)
        }
    }

    private fun assess(inputSent: Boolean?, actionSucceeded: Boolean?, image: ShowResult? = null): ActionAssessment {
        val render = RenderPolicy.single(image)
        val goal = if (image == null) RenderGoal.INPUT_ONLY else RenderGoal.LATEST_IMAGE
        val ok = RenderPolicy.achieved(goal, actionSucceeded == true, render.overall)
        return ActionAssessment(inputSent, actionSucceeded, render, ok)
    }
}
