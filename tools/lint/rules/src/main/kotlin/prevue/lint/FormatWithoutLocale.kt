package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.RequiresAnalysisApi
import dev.detekt.api.Rule
import org.jetbrains.kotlin.analysis.api.analyze
import org.jetbrains.kotlin.analysis.api.resolution.singleFunctionCallOrNull
import org.jetbrains.kotlin.analysis.api.resolution.symbol
import org.jetbrains.kotlin.analysis.api.types.KaClassType
import org.jetbrains.kotlin.psi.KtCallExpression
import org.jetbrains.kotlin.psi.KtQualifiedExpression
import org.jetbrains.kotlin.psi.KtStringTemplateExpression
import org.jetbrains.kotlin.psi.psiUtil.getQualifiedExpressionForSelectorOrThis

class FormatWithoutLocale(config: Config) :
    Rule(config, "기본 로캘로 서식화했다. String.format(Locale.ROOT, …)처럼 로캘을 넘긴다"), RequiresAnalysisApi {
    override fun visitCallExpression(expression: KtCallExpression) {
        super.visitCallExpression(expression)
        if (expression.calleeExpression?.text != "format") return
        analyze(expression) {
            val call = expression.resolveToCall()?.singleFunctionCallOrNull() ?: return
            val name = call.symbol.callableId?.asSingleFqName()?.asString()
            if (name != "kotlin.text.format" && name != "java.lang.String.format") return
            val firstParameter = call.signature.valueParameters.firstOrNull()?.returnType as? KaClassType
            if (firstParameter?.classId?.asSingleFqName()?.asString() == "java.util.Locale") return

            val qualified = expression.getQualifiedExpressionForSelectorOrThis() as? KtQualifiedExpression
            val literal = qualified?.receiverExpression as? KtStringTemplateExpression
            if (call.signature.receiverType?.isStringType == true &&
                (literal == null || !localeConversion.containsMatchIn(literal.text))
            ) return
            report(Finding(Entity.from(expression), description))
        }
    }

    private companion object {
        val localeConversion = Regex("%[-#+ 0,(]*\\d*(?:\\.\\d+)?[eEfgG]|%[-#+ 0(]*,[-#+ 0(]*\\d*[dfeEgG]")
    }
}
