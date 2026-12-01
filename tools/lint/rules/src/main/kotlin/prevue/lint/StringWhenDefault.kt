package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.Rule
import org.jetbrains.kotlin.psi.KtBlockExpression
import org.jetbrains.kotlin.psi.KtBlockStringTemplateEntry
import org.jetbrains.kotlin.psi.KtCallExpression
import org.jetbrains.kotlin.psi.KtConstantExpression
import org.jetbrains.kotlin.psi.KtExpression
import org.jetbrains.kotlin.psi.KtNameReferenceExpression
import org.jetbrains.kotlin.psi.KtPrefixExpression
import org.jetbrains.kotlin.psi.KtPsiUtil
import org.jetbrains.kotlin.psi.KtQualifiedExpression
import org.jetbrains.kotlin.psi.KtStringTemplateExpression
import org.jetbrains.kotlin.psi.KtThrowExpression
import org.jetbrains.kotlin.psi.KtWhenConditionWithExpression
import org.jetbrains.kotlin.psi.KtWhenExpression
import org.jetbrains.kotlin.psi.psiUtil.anyDescendantOfType

class StringWhenDefault(config: Config) :
    Rule(config, "문자열 분기에서 모르는 값을 받으면 오류를 내거나 그 값을 담아 실패로 답한다") {
    override fun visitWhenExpression(expression: KtWhenExpression) {
        super.visitWhenExpression(expression)
        val fallback = expression.entries.firstOrNull { it.isElse } ?: return
        val value = KtPsiUtil.deparenthesize(fallback.expression) ?: return
        val matchesString = expression.entries.any { entry ->
            entry.conditions.any { (it as? KtWhenConditionWithExpression)?.expression is KtStringTemplateExpression }
        }
        if (!matchesString || value.isEmptyOrLiteral() || value.signalsFailure()) return

        val subject = expression.subjectVariable?.name ?: expression.subjectExpression?.referenceName()
        if (subject != null && (value.referenceName() == subject ||
                value.anyDescendantOfType<KtNameReferenceExpression> { it.getReferencedName() == subject })
        ) return
        report(Finding(Entity.from(fallback), description))
    }

    private fun KtExpression.isEmptyOrLiteral(): Boolean = when (this) {
        is KtConstantExpression -> !text.startsWith("'")
        is KtPrefixExpression -> operationReference.text == "-" && baseExpression is KtConstantExpression
        is KtStringTemplateExpression -> !text.startsWith("\"\"\"") && entries.none { it is KtBlockStringTemplateEntry }
        is KtBlockExpression -> statements.isEmpty()
        is KtNameReferenceExpression -> getReferencedName() == "Unit"
        else -> false
    }

    private fun KtExpression.signalsFailure(): Boolean =
        this is KtThrowExpression || anyDescendantOfType<KtThrowExpression>() ||
            (this is KtCallExpression && calleeExpression?.text in failureCalls) ||
            anyDescendantOfType<KtCallExpression> { it.calleeExpression?.text in failureCalls }

    private fun KtExpression.referenceName(): String? = when (this) {
        is KtNameReferenceExpression -> getReferencedName()
        is KtQualifiedExpression -> (selectorExpression as? KtNameReferenceExpression)?.getReferencedName()
        else -> null
    }

    private companion object {
        val failureCalls = setOf("error", "check", "require", "fail", "TODO")
    }
}
