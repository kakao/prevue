package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.RequiresAnalysisApi
import dev.detekt.api.Rule
import org.jetbrains.kotlin.analysis.api.analyze
import org.jetbrains.kotlin.psi.KtCallExpression
import org.jetbrains.kotlin.psi.KtPsiUtil
import org.jetbrains.kotlin.psi.KtThisExpression

class SynchronizedThis(config: Config) :
    Rule(config, "synchronized(this) 대신 공유 상태를 액터나 StateFlow 스냅숏으로 둔다(D-89)"), RequiresAnalysisApi {
    override fun visitCallExpression(expression: KtCallExpression) {
        super.visitCallExpression(expression)
        val arguments = expression.valueArguments
        val lock = (arguments.firstOrNull { it.getArgumentName()?.asName?.asString() == "lock" }
            ?: arguments.firstOrNull())?.getArgumentExpression()
        if (KtPsiUtil.deparenthesize(lock) is KtThisExpression &&
            analyze(expression) { functionName(expression) == "kotlin.synchronized" }
        ) {
            report(Finding(Entity.from(expression), description))
        }
    }
}
