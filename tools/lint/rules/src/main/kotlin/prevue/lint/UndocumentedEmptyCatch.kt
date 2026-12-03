package prevue.lint

import com.intellij.psi.PsiComment
import com.intellij.psi.util.PsiTreeUtil
import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.Rule
import org.jetbrains.kotlin.psi.KtBlockExpression
import org.jetbrains.kotlin.psi.KtCatchClause
import org.jetbrains.kotlin.psi.psiUtil.anyDescendantOfType

class UndocumentedEmptyCatch(config: Config) :
    Rule(config, "빈 catch가 실패를 삼킨다. 처리할 이유가 있으면 동작이나 이유를 남긴다") {
    override fun visitCatchSection(catchClause: KtCatchClause) {
        super.visitCatchSection(catchClause)
        val body = catchClause.catchBody as? KtBlockExpression ?: return
        if (body.statements.isNotEmpty() || body.anyDescendantOfType<PsiComment>()) return
        if (hasSameLineComment(catchClause)) return
        report(Finding(Entity.from(catchClause), description))
    }

    private fun hasSameLineComment(catchClause: KtCatchClause): Boolean {
        var leaf = PsiTreeUtil.nextLeaf(catchClause)
        while (leaf != null && '\n' !in leaf.text) {
            if (leaf is PsiComment && leaf.text.startsWith("//")) return true
            leaf = PsiTreeUtil.nextLeaf(leaf)
        }
        return false
    }
}
