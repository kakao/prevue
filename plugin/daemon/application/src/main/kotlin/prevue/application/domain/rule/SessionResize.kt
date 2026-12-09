package prevue.application.domain.rule

import prevue.application.domain.model.FixedScreen
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.ScreenSize

object SessionResize {
    sealed interface Change {
        data object Same : Change
        data class InPlace(val widthDp: Int, val heightDp: Int) : Change
        data object Reopen : Change
    }

    fun between(before: PreviewSpec, after: PreviewSpec): Change {
        if (before == after) return Change.Same
        val from = fixed(before) ?: return Change.Reopen
        val to = fixed(after) ?: return Change.Reopen
        if (from.rest != to.rest) return Change.Reopen
        return if (from.widthDp == to.widthDp && from.heightDp == to.heightDp) Change.Same else Change.InPlace(to.widthDp, to.heightDp)
    }

    fun inPlace(spec: PreviewSpec): Boolean = fixed(spec) != null

    private fun fixed(spec: PreviewSpec): FixedScreen? = if (spec.appInsets != null) null else ScreenSize.fixedScreen(spec)
}
