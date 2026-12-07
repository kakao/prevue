package prevue.application.domain.rule

import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.SystemBars
import prevue.application.domain.model.systemBars

object SessionResize {
    data class Dp(val widthDp: Int, val heightDp: Int)

    fun between(before: PreviewSpec, after: PreviewSpec): Dp? {
        if (before == after) return null
        val from = fixedDp(before) ?: return null
        val to = fixedDp(after) ?: return null
        if (from == to) return null
        if (before.copy(params = before.params - SIZE_KEYS) != after.copy(params = after.params - SIZE_KEYS)) return null
        return to
    }

    private fun fixedDp(p: PreviewSpec): Dp? {
        if (p.appInsets != null || p.systemBars is SystemBars.Shown || "device" in p.params) return null
        val w = p.params["widthDp"]?.toIntOrNull() ?: return null
        val h = p.params["heightDp"]?.toIntOrNull() ?: return null
        return Dp(w, h).takeIf { w > 0 && h > 0 }
    }

    private val SIZE_KEYS = setOf("widthDp", "heightDp")
}
