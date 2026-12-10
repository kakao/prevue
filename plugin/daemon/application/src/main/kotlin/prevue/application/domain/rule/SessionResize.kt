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

    private val PROBE = ScreenSize.Dp(360, 640)

    fun between(before: PreviewSpec, after: PreviewSpec): Change {
        if (before == after) return Change.Same
        val to = reached(before, after) ?: return Change.Reopen
        return Change.InPlace(to.widthDp, to.heightDp)
    }

    fun inPlace(spec: PreviewSpec): Boolean = reached(spec, PROBE.applyTo(spec)) != null

    private fun reached(before: PreviewSpec, after: PreviewSpec): FixedScreen? = fixed(after)?.takeIf { it.rest == unsized(before) }

    private fun unsized(spec: PreviewSpec): PreviewSpec = fixed(spec)?.rest ?: spec

    private fun fixed(spec: PreviewSpec): FixedScreen? = if (spec.appInsets != null) null else ScreenSize.fixedScreen(spec)
}
