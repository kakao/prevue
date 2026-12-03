package prevue.lint

import dev.detekt.api.RuleSet
import dev.detekt.api.RuleSetId
import dev.detekt.api.RuleSetProvider

class NamingRuleSetProvider : RuleSetProvider {
    override val ruleSetId = RuleSetId("prevue-naming")

    override fun instance() = RuleSet(ruleSetId, listOf(::MeaninglessName))
}
