package prevue.application.domain.rule

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.ResourceEntry
import prevue.application.domain.model.ResourceKey
import prevue.application.domain.model.ResourceLookup
import prevue.application.domain.rule.ResourcePolicy.Plan

class ResourcePolicyTest {
    private fun k(name: String, type: String = "string", q: String = "") = ResourceKey(type, name, q)
    private fun e(name: String, value: String, type: String = "string", q: String = "") = ResourceEntry(k(name, type, q), value)
    private fun apk(vararg pairs: Pair<ResourceKey, String>): (ResourceKey) -> ResourceLookup {
        val m = pairs.toMap()
        return { key -> m[key]?.let { ResourceLookup.Value(it) } ?: if (m.keys.any { it.type == key.type && it.name == key.name }) ResourceLookup.NoConfig else ResourceLookup.NoName }
    }
    private fun stale(p: Plan, contains: String) = assertTrue(contains in p.stale?.text.orEmpty(), "$p 에 '$contains'가 없다")

    @Test fun `저장 전 값이 지금 값이면 바뀐 값만 넣는다`() {
        val p = ResourcePolicy.plan(listOf(e("title", "A"), e("done", "Done")), listOf(e("title", "B"), e("done", "Done")), apk(k("title") to "A", k("done") to "Done"))
        assertEquals(Plan(listOf(k("title"))), p)
    }

    @Test fun `값이 그대로면 Same이다 — 주석 · 공백 · 순서`() {
        assertEquals(Plan(), ResourcePolicy.plan(listOf(e("a", "1"), e("b", "2")), listOf(e("b", "2"), e("a", "1")), apk(k("a") to "1", k("b") to "2")))
    }

    @Test fun `다른 정의가 이기는 항목을 고치면 낡음이다`() {
        val p = ResourcePolicy.plan(listOf(e("tint", "#fffcfcfc", "color")), listOf(e("tint", "#ff000000", "color")), apk(k("tint", "color") to "#ffa23f16"))
        stale(p, "another definition")
    }

    @Test fun `새 항목이 섞여도 바뀐 기존 값은 넣는다`() {
        val p = ResourcePolicy.plan(listOf(e("a", "1")), listOf(e("a", "2"), e("b", "new")), apk(k("a") to "1"))
        assertEquals(Plan(listOf(k("a")), added = listOf(k("b"))), p)
    }

    @Test fun `값 타입의 새 항목은 더하고 스타일은 낡음이다`() {
        val added = ResourcePolicy.plan(listOf(e("a", "1")), listOf(e("a", "1"), e("b", "2"), e("gap", "8dp", "dimen")), apk(k("a") to "1"))
        assertEquals(Plan(added = listOf(k("b"), k("gap", "dimen"))), added)
        stale(ResourcePolicy.plan(listOf(e("a", "1")), listOf(e("a", "1"), e("Theme", "p{}", "style")), apk(k("a") to "1")), "style")
    }

    @Test fun `꺼진 동안 바뀐 값은 정의가 하나뿐일 때만 넣는다`() {
        val entries = listOf(e("a", "새 값"), e("same", "1"), e("fresh", "2"), e("won", "main"), e("same", "1", q = "ko"), e("a", "한국어", q = "ko"))
        val now = apk(k("a") to "옛 값", k("same") to "1", k("won") to "debug")
        val plan = ResourcePolicy.behind(entries, now) { it.name == "won" }
        assertEquals(listOf(k("a"), k("a", q = "ko")), plan.patch)
        assertEquals(listOf(k("fresh")), plan.added)
        stale(plan, "another definition")
    }

    @Test fun `꺼진 동안 바뀐 스타일과 이상 공백은 낡음이다`() {
        stale(ResourcePolicy.behind(listOf(e("Theme", "p{a=1}", "style")), apk(k("Theme", "style") to "p{}")) { false }, "style")
        stale(ResourcePolicy.behind(listOf(e("a", "x\u2028y")), apk(k("a") to "x")) { false }, "whitespace")
        stale(ResourcePolicy.behind(listOf(e("a", "1"), e("a", "2")), apk(k("a") to "1")) { false }, "defined twice")
    }

    @Test fun `항목이 빠지면 낡음이다`() {
        stale(ResourcePolicy.plan(listOf(e("a", "1"), e("b", "2")), listOf(e("a", "1")), apk(k("a") to "1", k("b") to "2")), "was removed")
    }

    @Test fun `아무도 정의하지 않은 한정자를 더하는 것은 넣는다`() {
        val p = ResourcePolicy.plan(emptyList(), listOf(e("title", "제목", q = "ko")), apk(k("title") to "Title"))
        assertEquals(Plan(listOf(k("title", q = "ko"))), p)
    }

    @Test fun `다른 곳이 정의한 한정자를 더하는 것은 낡음이다`() {
        stale(ResourcePolicy.plan(emptyList(), listOf(e("title", "제목", q = "ko")), apk(k("title") to "Title", k("title", q = "ko") to "타이틀")), "another definition")
    }

    @Test fun `리소스 APK에 그 한정자가 없는 항목을 고치면 낡음이다`() {
        stale(ResourcePolicy.plan(listOf(e("pad", "8dp", "dimen", "land")), listOf(e("pad", "12dp", "dimen", "land")), apk(k("pad", "dimen") to "8dp")), "qualifier")
    }

    @Test fun `값 타입이 아닌 것이 바뀌면 낡음이다`() {
        stale(ResourcePolicy.plan(listOf(e("Theme", "p{}", "style")), listOf(e("Theme", "p{a=1}", "style")), apk(k("Theme", "style") to "p{}")), "style")
    }

    @Test fun `같은 항목이 두 번이면 낡음이다`() {
        stale(ResourcePolicy.plan(listOf(e("a", "1")), listOf(e("a", "1"), e("a", "2")), apk(k("a") to "1")), "defined twice")
    }

    @Test fun `aapt2가 다르게 읽는 공백이 새로 들어오면 낡음이다`() {
        stale(ResourcePolicy.plan(listOf(e("a", "x y")), listOf(e("a", "x y")), apk(k("a") to "x y")), "whitespace")
        assertEquals(Plan(listOf(k("a"))), ResourcePolicy.plan(listOf(e("a", "x y")), listOf(e("a", "x z")), apk(k("a") to "x y")))
    }

    @Test fun `얹은 값이 지금 값이다 — 되돌리기도 넣는다`() {
        assertEquals(Plan(listOf(k("a"))), ResourcePolicy.plan(listOf(e("a", "B")), listOf(e("a", "A")), apk(k("a") to "B")))
    }

    @Test fun `새 값이 이미 지금 값이면 넣을 것이 없다`() {
        assertEquals(Plan(), ResourcePolicy.plan(listOf(e("a", "1")), listOf(e("a", "2")), apk(k("a") to "2")))
    }
}
