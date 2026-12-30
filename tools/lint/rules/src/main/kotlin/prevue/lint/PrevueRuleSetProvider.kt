package prevue.lint

import dev.detekt.api.RuleSet
import dev.detekt.api.RuleSetId
import dev.detekt.api.RuleSetProvider

class PrevueRuleSetProvider : RuleSetProvider {
    override val ruleSetId = RuleSetId("prevue")

    override fun instance() = RuleSet(
        ruleSetId,
        listOf(
            ::BlockingFuture, ::IgnoredRename, ::DiscardedCatchingResult, ::SynchronizedThis,
            ::FormatWithoutLocale, ::UndocumentedEmptyCatch, ::StringWhenDefault, ::InjectedDefault, ::FileLength,
            ::DirectDispatchers, ::ThreadDevice, ::HttpTransport,
        ),
    )
}
