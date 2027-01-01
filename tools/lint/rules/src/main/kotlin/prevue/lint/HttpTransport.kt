package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.Rule
import org.jetbrains.kotlin.psi.KtDotQualifiedExpression
import org.jetbrains.kotlin.psi.KtElement
import org.jetbrains.kotlin.psi.KtSimpleNameExpression
import org.jetbrains.kotlin.psi.KtUserType

class HttpTransport(config: Config) :
    Rule(config, "JDK HTTP 객체는 전송과 인증 구현에서만 사용한다. 컨트롤러는 HttpRequest와 HttpReply를 쓴다") {
    override fun visitDotQualifiedExpression(expression: KtDotQualifiedExpression) {
        super.visitDotQualifiedExpression(expression)
        val name = expression.selectorExpression as? KtSimpleNameExpression
        if (name?.getReferencedName() == "httpserver") checkPackage(expression)
    }

    override fun visitUserType(type: KtUserType) {
        super.visitUserType(type)
        if (type.referencedName == "httpserver") checkPackage(type)
    }

    private fun checkPackage(element: KtElement) {
        if (element.text.filterNot { it.isWhitespace() || it == '`' } == "com.sun.net.httpserver") {
            report(Finding(Entity.from(element), description))
        }
    }
}
