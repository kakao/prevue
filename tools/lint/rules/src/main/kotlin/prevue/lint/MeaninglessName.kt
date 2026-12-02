package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Configuration
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.Rule
import dev.detekt.api.config
import org.jetbrains.kotlin.lexer.KtTokens
import org.jetbrains.kotlin.psi.KtCatchClause
import org.jetbrains.kotlin.psi.KtDestructuringDeclaration
import org.jetbrains.kotlin.psi.KtDestructuringDeclarationEntry
import org.jetbrains.kotlin.psi.KtForExpression
import org.jetbrains.kotlin.psi.KtFunctionLiteral
import org.jetbrains.kotlin.psi.KtFunctionType
import org.jetbrains.kotlin.psi.KtModifierListOwner
import org.jetbrains.kotlin.psi.KtNamedDeclaration
import org.jetbrains.kotlin.psi.KtParameter
import org.jetbrains.kotlin.psi.KtProperty
import org.jetbrains.kotlin.psi.psiUtil.getStrictParentOfType

class MeaninglessName(config: Config) :
    Rule(config, "무엇을 담는지 말하는 이름으로 쓴다") {

    @Configuration("이름 전체가 이것이면 뜻이 흐린 이름이다")
    private val forbiddenNames: List<String> by config(emptyList())

    override fun visitProperty(property: KtProperty) {
        super.visitProperty(property)
        if (!property.isOverriding()) check(property, Place.ELSEWHERE)
    }

    override fun visitParameter(parameter: KtParameter) {
        super.visitParameter(parameter)
        if (parameter.destructuringDeclaration != null || parameter.getStrictParentOfType<KtFunctionType>() != null) return
        val owner = parameter.ownerFunction
        val place = when {
            parameter.isLoopParameter -> Place.LOOP
            parameter.parent?.parent is KtCatchClause -> Place.CATCH
            owner is KtFunctionLiteral -> owner.lambdaPlace()
            else -> Place.ELSEWHERE
        }
        if (parameter.isOverriding() || (owner as? KtModifierListOwner)?.isOverriding() == true) return
        check(parameter, place)
    }

    override fun visitDestructuringDeclarationEntry(multiDeclarationEntry: KtDestructuringDeclarationEntry) {
        super.visitDestructuringDeclarationEntry(multiDeclarationEntry)
        val declaration = multiDeclarationEntry.parent as? KtDestructuringDeclaration
        val holder = declaration?.parent
        val place = when {
            holder is KtForExpression || (holder as? KtParameter)?.isLoopParameter == true -> Place.LOOP
            holder is KtParameter && holder.ownerFunction is KtFunctionLiteral -> Place.LAMBDA
            else -> Place.ELSEWHERE
        }
        check(multiDeclarationEntry, place)
    }

    private fun KtFunctionLiteral.lambdaPlace() = if (valueParameters.size == 2) Place.PAIRED_LAMBDA else Place.LAMBDA

    private fun KtModifierListOwner.isOverriding() = hasModifier(KtTokens.OVERRIDE_KEYWORD)

    private fun check(declaration: KtNamedDeclaration, place: Place) {
        val name = declaration.name ?: return
        val meaningless = when {
            name in forbiddenNames -> true
            name.length != 1 -> false
            else -> name !in ANYWHERE && name !in place.allowed
        }
        if (meaningless) {
            report(Finding(Entity.atName(declaration), "`$name` 는 뜻을 알 수 없는 이름이다. $description"))
        }
    }

    private enum class Place(val allowed: Set<String>) {
        LOOP(INDEXES),
        LAMBDA(INDEXES),
        PAIRED_LAMBDA(INDEXES + setOf("a", "b")),
        CATCH(setOf("e")),
        ELSEWHERE(emptySet()),
    }

    private companion object {
        val ANYWHERE = setOf("_", "x", "y")
        val INDEXES = setOf("i", "j", "k")
    }
}
