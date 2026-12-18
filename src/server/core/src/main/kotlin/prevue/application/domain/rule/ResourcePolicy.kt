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

    fun behind(
        entries: List<ResourceEntry>, lookup: (ResourceKey) -> ResourceLookup, definedElsewhere: (ResourceKey) -> Boolean,
    ): Plan {
        entries.groupBy { it.key }.entries.firstOrNull { it.value.size > 1 }?.let { return Plan(stale = phrase("resource.twice", "at" to label(it.key))) }
        val patch = ArrayList<ResourceKey>()
        val added = ArrayList<ResourceKey>()
        var stale: Phrase? = null
        for ((key, value) in entries) when (val verdict = judgeBehind(key, value, lookup, definedElsewhere)) {
            Verdict.Skip -> {}
            Verdict.Patch -> patch += key
            Verdict.Add -> added += key
            is Verdict.Stale -> if (stale == null) stale = verdict.why
        }
        return Plan(patch, stale, added)
    }

    private fun judgeBehind(
        key: ResourceKey, value: String, lookup: (ResourceKey) -> ResourceLookup, definedElsewhere: (ResourceKey) -> Boolean,
    ): Verdict {
        val now = lookup(key)
        if (now == ResourceLookup.Value(value)) return Verdict.Skip
        if (now == ResourceLookup.NoConfig && lookup(key.copy(qualifiers = "")) == ResourceLookup.Value(value)) return Verdict.Skip
        val at = label(key)
        return when {
            key.type !in VALUE_TYPES -> Verdict.Stale(phrase("resource.notValue", "at" to at, "type" to key.type))
            definedElsewhere(key) -> Verdict.Stale(phrase("resource.shadowed", "at" to at))
            oddSpaces(value).isNotEmpty() -> Verdict.Stale(phrase("resource.spaces", "at" to at))
            now == ResourceLookup.NoName -> Verdict.Add
            else -> Verdict.Patch
        }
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
