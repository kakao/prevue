package prevue.domain.policy

import prevue.domain.model.ActionAssessment
import prevue.domain.model.ActionOutcome
import prevue.domain.model.ActionOutcome.FAILED
import prevue.domain.model.ActionOutcome.SUCCEEDED
import prevue.domain.model.ActionResult
import prevue.domain.model.FocusResult
import prevue.domain.model.InputDelivery
import prevue.domain.model.InputDelivery.NOT_REQUIRED
import prevue.domain.model.InputDelivery.NOT_SENT
import prevue.domain.model.InputDelivery.SENT
import prevue.domain.model.Miss
import prevue.domain.model.RenderGoal
import prevue.domain.model.ScrollResult
import prevue.domain.model.ShowResult
import prevue.domain.model.TouchResult
import prevue.domain.model.TextEntry
import prevue.domain.model.TypeResult

object ActionPolicy {
    fun assess(result: ActionResult): ActionAssessment = when (result) {
        is FocusResult.On -> assess(NOT_REQUIRED, SUCCEEDED, result.result)
        is FocusResult.Off -> assess(NOT_REQUIRED, SUCCEEDED)
        is TouchResult.Sent -> assess(SENT, SUCCEEDED)
        is TouchResult.Missed, is TypeResult.NoField -> assess(NOT_SENT, FAILED)
        is TypeResult.InputFailed -> assess(result.delivery, FAILED)
        is TouchResult.Settled -> afterInput(result.inputSent, result.result)
        is TypeResult.Settled -> typed(result)
        is ScrollResult.Missed -> assess((result.miss as? Miss.Broken)?.delivery ?: NOT_SENT, FAILED)
        is ScrollResult.Settled -> when (val target = result.target) {
            null -> afterInput(result.inputSent, result.result)
            else -> assess(if (result.inputSent) SENT else NOT_SENT, target, result.result)
        }
    }

    private fun typed(result: TypeResult.Settled) = when (result.commit) {
        null -> assess(NOT_SENT, FAILED)
        TextEntry.Commit.DECLINED -> assess(NOT_SENT, FAILED, result.result)
        TextEntry.Commit.ACCEPTED -> assess(SENT, SUCCEEDED, result.result)
    }

    private fun afterInput(sent: Boolean, image: ShowResult) =
        if (sent) assess(SENT, SUCCEEDED, image) else assess(NOT_SENT, FAILED)

    private fun assess(delivery: InputDelivery, action: ActionOutcome, image: ShowResult? = null): ActionAssessment {
        val render = RenderPolicy.single(image)
        val goal = if (image == null) RenderGoal.INPUT_ONLY else RenderGoal.LATEST_IMAGE
        val ok = RenderPolicy.achieved(goal, action == SUCCEEDED, render.overall)
        return ActionAssessment(delivery, action, render, ok)
    }
}
