package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.RequiresAnalysisApi
import dev.detekt.api.Rule
import org.jetbrains.kotlin.analysis.api.analyze
import org.jetbrains.kotlin.analysis.api.symbols.KaClassLikeSymbol
import org.jetbrains.kotlin.idea.references.mainReference
import org.jetbrains.kotlin.psi.KtImportDirective
import org.jetbrains.kotlin.psi.KtPackageDirective
import org.jetbrains.kotlin.psi.KtSimpleNameExpression

class DirectDispatchers(config: Config) :
    Rule(config, "디스패처는 PrevueDispatchers로 주입받는다. 직접 생성은 PrevueDaemon 한 곳에만 둔다"), RequiresAnalysisApi {
    override fun visitImportDirective(importDirective: KtImportDirective) {
        super.visitImportDirective(importDirective)
        val imported = importDirective.importedFqName?.asString() ?: return
        if (imported == DISPATCHERS || imported.startsWith("$DISPATCHERS.")) {
            report(Finding(Entity.from(importDirective), description))
        }
    }

    override fun visitSimpleNameExpression(expression: KtSimpleNameExpression) {
        super.visitSimpleNameExpression(expression)
        if (inImportOrPackage(expression)) return
        val matched = analyze(expression) {
            val symbol = expression.mainReference.resolveToSymbol() as? KaClassLikeSymbol
            symbol?.classId?.asSingleFqName()?.asString() == DISPATCHERS
        }
        if (matched) {
            report(Finding(Entity.from(expression), description))
        }
    }

    private fun inImportOrPackage(expression: KtSimpleNameExpression): Boolean {
        var current = expression.parent
        while (current != null) {
            if (current is KtImportDirective || current is KtPackageDirective) return true
            current = current.parent
        }
        return false
    }

    private companion object {
        const val DISPATCHERS = "kotlinx.coroutines.Dispatchers"
    }
}
