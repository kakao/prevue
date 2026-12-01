package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.RequiresAnalysisApi
import dev.detekt.api.Rule
import org.jetbrains.kotlin.analysis.api.analyze
import org.jetbrains.kotlin.name.ClassId
import org.jetbrains.kotlin.name.FqName
import org.jetbrains.kotlin.psi.KtCallExpression
import org.jetbrains.kotlin.psi.KtImportDirective
import org.jetbrains.kotlin.psi.KtTypeReference

class BlockingFuture(config: Config) :
    Rule(config, "application에서 Future를 쓴다. suspend로 기다리거나 포트 뒤 infrastructure로 옮긴다"), RequiresAnalysisApi {
    override fun visitImportDirective(importDirective: KtImportDirective) {
        super.visitImportDirective(importDirective)
        val imported = importDirective.importedFqName?.asString() ?: return
        if (imported.startsWith("java.util.concurrent.") && imported.endsWith("Future")) {
            report(Finding(Entity.from(importDirective), description))
        }
    }

    override fun visitTypeReference(typeReference: KtTypeReference) {
        super.visitTypeReference(typeReference)
        if (analyze(typeReference) { typeReference.type.isSubtypeOf(future) }) {
            report(Finding(Entity.from(typeReference), description))
        }
    }

    override fun visitCallExpression(expression: KtCallExpression) {
        super.visitCallExpression(expression)
        if (analyze(expression) { expression.expressionType?.isSubtypeOf(future) == true }) {
            report(Finding(Entity.from(expression), description))
        }
    }

    private companion object {
        val future = ClassId.topLevel(FqName("java.util.concurrent.Future"))
    }
}
