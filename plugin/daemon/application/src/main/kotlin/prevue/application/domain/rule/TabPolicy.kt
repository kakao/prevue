package prevue.application.domain.rule

import prevue.application.domain.model.Tab

object TabPolicy {
    const val LIMIT = 10

    fun evict(tabs: List<Tab>, active: String?): Tab? =
        if (tabs.size <= LIMIT) null else tabs.filter { it.key != active }.minByOrNull { it.seenAtMs }

    fun next(tabs: List<Tab>, closing: String): Tab? {
        val at = tabs.indexOfFirst { it.key == closing }
        if (at < 0) return null
        return tabs.getOrNull(at + 1) ?: tabs.getOrNull(at - 1)
    }
}
