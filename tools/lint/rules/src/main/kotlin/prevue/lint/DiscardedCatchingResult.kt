package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.RequiresAnalysisApi
import dev.detekt.api.Rule
import org.jetbrains.kotlin.analysis.api.KaSession
import org.jetbrains.kotlin.analysis.api.analyze
import org.jetbrains.kotlin.analysis.api.symbols.KaCallableSymbol
import org.jetbrains.kotlin.idea.references.mainReference
import org.jetbrains.kotlin.psi.KtCallExpression
import org.jetbrains.kotlin.psi.KtNameReferenceExpression
import org.jetbrains.kotlin.psi.KtParenthesizedExpression
import org.jetbrains.kotlin.psi.KtQualifiedExpression
import org.jetbrains.kotlin.psi.psiUtil.getQualifiedExpressionForSelectorOrThis

class DiscardedCatchingResult(config: Config) :
    Rule(config, "runCatching의 실패를 버렸다. onFailure 또는 getOrElse로 알리거나 예외를 그대로 둔다"), RequiresAnalysisApi {
    override fun visitCallExpression(expression: KtCallExpression) {
        super.visitCallExpression(expression)
        val name = (expression.calleeExpression as? KtNameReferenceExpression)?.getReferencedName() ?: return
        if (name !in catchingNames && expression.containingKtFile.importDirectives.none {
                it.aliasName == name && it.importedFqName?.asString() in catchingFunctions
            }
        ) return
        analyze(expression) {
            if (functionName(expression) in catchingFunctions && discardsFailure(expression)) {
                report(Finding(Entity.from(expression), description))
            }
        }
    }

    private fun KaSession.discardsFailure(call: KtCallExpression): Boolean {
        var result = call.getQualifiedExpressionForSelectorOrThis()
        while (true) {
            val parent = result.parent
            result = when {
                parent is KtParenthesizedExpression -> parent
                parent is KtQualifiedExpression && parent.receiverExpression == result -> {
                    val selector = parent.selectorExpression
                    val tail = when (selector) {
                        is KtCallExpression -> functionName(selector)
                        is KtNameReferenceExpression ->
                            (selector.mainReference.resolveToSymbol() as? KaCallableSymbol)
                                ?.callableId?.asSingleFqName()?.asString()
                        else -> null
                    }
                    if (tail in handledTails) return false
                    parent
                }
                else -> return !result.isUsedAsExpression
            }
        }
    }

    private companion object {
        val catchingFunctions = setOf("kotlin.runCatching", "prevue.application.lang.runCatchingCancellable")
        val catchingNames = catchingFunctions.map { it.substringAfterLast('.') }.toSet()
        val handledTails = setOf(
            "kotlin.onFailure", "kotlin.getOrElse", "kotlin.getOrThrow", "kotlin.getOrDefault",
            "kotlin.fold", "kotlin.Result.exceptionOrNull", "kotlin.Result.isSuccess", "kotlin.Result.isFailure",
            "kotlin.recover", "kotlin.recoverCatching",
        )
    }
}
