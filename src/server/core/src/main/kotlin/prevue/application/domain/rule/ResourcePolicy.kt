package prevue.application.domain.rule

import prevue.application.domain.model.Phrase
import prevue.application.domain.model.phrase
import prevue.application.domain.model.ResourceEntry
import prevue.application.domain.model.ResourceKey
import prevue.application.domain.model.ResourceLookup

object ResourcePolicy {
    val VALUE_TYPES = setOf("string", "color", "dimen", "plurals", "array", "integer", "bool", "fraction")

    data class Plan(val patch: List<ResourceKey> = emptyList(), val stale: Phrase? = null, val added: List<ResourceKey> = emptyList()) {
        val same: Boolean get() = patch.isEmpty() && added.isEmpty() && stale == null
    }

    fun plan(old: List<ResourceEntry>, new: List<ResourceEntry>, lookup: (ResourceKey) -> ResourceLookup): Plan {
        new.groupBy { it.key }.entries.firstOrNull { it.value.size > 1 }?.let { return Plan(stale = phrase("resource.twice", "at" to label(it.key))) }
        val before = old.associate { it.key to it.value }
        val after = new.associate { it.key to it.value }
        val patch = ArrayList<ResourceKey>()
        val added = ArrayList<ResourceKey>()
        var stale: Phrase? = null
        for (key in before.keys + after.keys) {
            val o = before[key]
            val n = after[key]
            if (o == n) continue
            when (val v = judge(key, o, n, lookup)) {
                Verdict.Skip -> {}
                Verdict.Patch -> patch += key
                Verdict.Add -> added += key
                is Verdict.Stale -> if (stale == null) stale = v.why
            }
        }
        return Plan(patch, stale, added)
    }

    private sealed interface Verdict {
        data object Patch : Verdict
        data object Add : Verdict
        data object Skip : Verdict
        data class Stale(val why: Phrase) : Verdict
    }

    private fun judge(key: ResourceKey, o: String?, n: String?, lookup: (ResourceKey) -> ResourceLookup): Verdict {
        val at = label(key)
        if (key.type !in VALUE_TYPES) return Verdict.Stale(phrase("resource.notValue", "at" to at, "type" to key.type))
        if (n == null) return Verdict.Stale(phrase("resource.removed", "at" to at))
        if ((oddSpaces(n) - oddSpaces(o.orEmpty())).isNotEmpty()) return Verdict.Stale(phrase("resource.spaces", "at" to at))
        return when (val now = lookup(key)) {
            ResourceLookup.NoName -> Verdict.Add
            ResourceLookup.NoConfig -> if (o == null) Verdict.Patch else Verdict.Stale(phrase("resource.noConfig", "at" to at))
            is ResourceLookup.Value -> when (now.value) {
                n -> Verdict.Skip
                o -> Verdict.Patch
                else -> Verdict.Stale(phrase("resource.shadowed", "at" to at))
            }
        }
    }

    fun undeclared(key: ResourceKey): Phrase = phrase("resource.new", "at" to label(key))

    private fun label(k: ResourceKey) = "@${k.type}/${k.name}" + if (k.qualifiers.isEmpty()) "" else " (${k.qualifiers})"

    private fun oddSpaces(s: String): Set<Char> = s.filter { (it.isWhitespace() || Character.isSpaceChar(it)) && it != ' ' && it != '\n' && it != '\t' }.toSet()
}
