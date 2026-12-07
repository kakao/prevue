package prevue.application.domain.rule

import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.SystemBars
import prevue.application.domain.model.systemBars

object SessionResize {
    sealed interface Change {
        data object Same : Change
        data class InPlace(val widthDp: Int, val heightDp: Int) : Change
        data object Reopen : Change
    }

    fun between(before: PreviewSpec, after: PreviewSpec): Change {
        if (before == after) return Change.Same
        val from = fixedDp(before) ?: return Change.Reopen
        val to = fixedDp(after) ?: return Change.Reopen
        if (before.copy(params = before.params - SIZE_KEYS) != after.copy(params = after.params - SIZE_KEYS)) return Change.Reopen
        return if (from == to) Change.Same else to
    }

    fun inPlace(spec: PreviewSpec): Boolean = fixedDp(spec) != null

    private fun fixedDp(spec: PreviewSpec): Change.InPlace? {
        if (spec.appInsets != null || spec.systemBars is SystemBars.Shown || "device" in spec.params) return null
        val width = spec.params["widthDp"]?.toIntOrNull() ?: return null
        val height = spec.params["heightDp"]?.toIntOrNull() ?: return null
        return Change.InPlace(width, height).takeIf { width > 0 && height > 0 }
    }

    private val SIZE_KEYS = setOf("widthDp", "heightDp")
}
