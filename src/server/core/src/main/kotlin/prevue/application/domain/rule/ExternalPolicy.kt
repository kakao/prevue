package prevue.application.domain.rule

import prevue.application.domain.model.BuildChange

object ExternalPolicy {
    sealed interface Plan {
        data object Noted : Plan
        data object NoPreview : Plan
        data object OutputsGone : Plan
        data object BuildPending : Plan
        data class Redraw(val clear: List<String>) : Plan
    }

    fun plan(change: BuildChange, done: Boolean, hasPreview: Boolean, rebuilt: List<String> = emptyList()): Plan = when {
        change.built.isEmpty() -> Plan.Noted
        !hasPreview -> Plan.NoPreview
        !done -> Plan.BuildPending
        !change.outputsExist -> Plan.OutputsGone
        else -> Plan.Redraw(clear = rebuilt)
    }
}
