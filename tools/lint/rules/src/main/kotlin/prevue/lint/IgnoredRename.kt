package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.RequiresAnalysisApi
import dev.detekt.api.Rule
import org.jetbrains.kotlin.analysis.api.analyze
import org.jetbrains.kotlin.psi.KtCallExpression
import org.jetbrains.kotlin.psi.psiUtil.getQualifiedExpressionForSelectorOrThis

class IgnoredRename(config: Config) :
    Rule(config, "renameTo 결과를 확인해 실패를 알리거나 Files.move로 예외를 받는다"), RequiresAnalysisApi {
    override fun visitCallExpression(expression: KtCallExpression) {
        super.visitCallExpression(expression)
        if (expression.calleeExpression?.text != "renameTo") return
        analyze(expression) {
            if (functionName(expression) == "java.io.File.renameTo" &&
                !expression.getQualifiedExpressionForSelectorOrThis().isUsedAsExpression
            ) {
                report(Finding(Entity.from(expression), description))
            }
        }
    }
}
