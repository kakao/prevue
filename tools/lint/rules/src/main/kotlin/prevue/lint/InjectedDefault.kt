package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.RequiresAnalysisApi
import dev.detekt.api.Rule
import org.jetbrains.kotlin.analysis.api.KaSession
import org.jetbrains.kotlin.analysis.api.analyze
import org.jetbrains.kotlin.analysis.api.types.KaClassType
import org.jetbrains.kotlin.name.ClassId
import org.jetbrains.kotlin.name.FqName
import org.jetbrains.kotlin.psi.KtAnnotated
import org.jetbrains.kotlin.psi.KtNamedFunction
import org.jetbrains.kotlin.psi.KtParameter
import org.jetbrains.kotlin.psi.KtPrimaryConstructor

class InjectedDefault(config: Config) :
    Rule(config, "한정자 없는 주입 인자의 기본값은 다른 바인딩으로 바뀔 수 있다. 한정자를 붙이거나 그래프가 값을 준다"),
    RequiresAnalysisApi {
    override fun visitParameter(parameter: KtParameter) {
        super.visitParameter(parameter)
        if (!parameter.hasDefaultValue()) return
        val owner = parameter.ownerFunction ?: return
        analyze(parameter) {
            val injected = hasAnnotation(owner, inject) ||
                (owner is KtPrimaryConstructor && hasAnnotation(owner.getContainingClassOrObject(), inject)) ||
                (owner is KtNamedFunction && hasAnnotation(owner, provides))
            if (injected && !hasQualifier(parameter)) {
                report(Finding(Entity.from(parameter), description))
            }
        }
    }

    private fun KaSession.hasAnnotation(target: KtAnnotated, annotation: ClassId): Boolean =
        target.annotationEntries.any { (it.typeReference?.type as? KaClassType)?.classId == annotation }

    private fun KaSession.hasQualifier(parameter: KtParameter): Boolean =
        parameter.annotationEntries.any {
            val type = it.typeReference?.type as? KaClassType
            type?.classId == assisted || type?.classId == named || type?.symbol?.annotations?.contains(qualifier) == true
        }

    private companion object {
        fun metro(name: String) = ClassId.topLevel(FqName("dev.zacsweers.metro.$name"))

        val inject = metro("Inject")
        val provides = metro("Provides")
        val named = metro("Named")
        val assisted = metro("Assisted")
        val qualifier = metro("Qualifier")
    }
}
