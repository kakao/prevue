package prevue.infrastructure.controller.cli.verdict

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.CardView
import prevue.application.domain.model.FailureKind
import prevue.application.domain.model.RenderArtifact
import prevue.application.domain.model.Verbatim
import prevue.application.domain.model.WaitResult
import prevue.infrastructure.controller.cli.command.Wait
import prevue.infrastructure.json.Json
import prevue.server.fake.asSourceFile

private const val REPO = "/Users/someone/Desktop/Company/ShopMall/worktree-feature-route-planner"
private const val OUT = "/Users/someone/.prevue/projects/Users_someone_Desktop_Company_ShopMall_worktree-feature-route-planner/server/out"
private const val CARD_BYTES = 1000

class WaitAnswerTest {
    private val file = File("$REPO/feature/route/planner/src/main/kotlin/com/acme/shop/feature/route/planner/ui/RoutePointEditor.kt")
    private val tab = mapOf("tab" to file.path)

    private fun card(index: Int): CardView {
        val name = "RoutePointEditorWithLongDestinationNamePreview$index"
        val id = "com.acme.shop.feature.route.planner.ui.RoutePointEditorKt.$name"
        fun drawn(suffix: String) = RenderArtifact("$OUT/$id-0$suffix", "$id-0$suffix")
        return CardView(
            index, id, id, name, mapOf("name" to "다크 · 폰트 1.3배 · 경유지 셋", "uiMode" to "32"), gen = 1, stale = false, rendered = true,
            paramIndex = index % 3, paramCount = 3, paramLabel = "X".repeat(24), ok = true, failure = null, message = null, width = 100, height = 100,
            artifactRevision = 1_759_550_000_000, image = drawn(".png"), tree = drawn(".viewinfo.json"), taskMs = 12, renderMs = 12,
            phases = mapOf("buildMs" to 12, "treeMs" to 12), thumbnail = drawn(".thumb.png"),
        )
    }

    private fun board(cards: List<CardView>, complete: Boolean = true, interactive: Int? = null) =
        WaitResult.BoardDone(file.asSourceFile(), 1, complete, waitedMs = 5, stale = emptyMap(), cards = cards, interactiveCard = interactive)

    private fun answer(result: WaitResult, detail: Boolean = false, moved: Map<String, Any?> = tab) =
        Verdict.of(Wait, result.reply(moved, detail))

    private fun cards(answer: Map<String, Any?>) = (answer["cards"] as List<*>).map { it as Map<*, *> }

    @Test fun `다섯 장 보드가 카드당 1KB 를 넘지 않는다`() {
        val bytes = Json.str(answer(board(List(5, ::card)))).toByteArray().size
        assertTrue(bytes / 5 <= CARD_BYTES, "카드당 ${bytes / 5}B")
    }

    @Test fun `카드는 스킬이 읽는 것만 싣고 detail 이면 축소 그림과 트리를 더한다`() {
        val brief = listOf("index", "name", "ok", "label", "paramIndex", "paramCount", "paramLabel", "image", "changed")
        assertEquals(brief, cards(answer(board(listOf(card(0))))).single().keys.toList())
        val full = cards(answer(board(listOf(card(0))), detail = true)).single()
        assertEquals(brief.dropLast(1) + listOf("thumb", "tree", "changed"), full.keys.toList())
        assertEquals("$OUT/${card(0).fqn}-0.viewinfo.json", full["tree"])
    }

    @Test fun `그리지 못한 카드는 이유를 싣고 없는 것은 싣지 않는다`() {
        val failed = card(1).copy(ok = false, failure = FailureKind.EXCEPTION, message = Verbatim("렌더 예외"), image = null, paramLabel = null)
        val shown = cards(answer(board(listOf(failed)))).single()
        assertEquals("EXCEPTION", shown["failure"])
        assertEquals("렌더 예외", shown["message"])
        assertFalse("image" in shown)
        assertFalse("paramLabel" in shown)
        assertFalse("paramCount" in cards(answer(board(listOf(card(0).copy(paramCount = 1))))).single())
    }

    @Test fun `판정이 앞이고 카드가 맨 끝이다`() {
        val answer = answer(board(List(25, ::card), complete = false, interactive = 5), moved = mapOf("tab" to "opened", "closedTab" to "/r/Old.kt"))
        assertEquals(listOf("ok", "outcome", "exitCode", "complete", "interactive", "message", "file", "tab", "closedTab", "cards"), answer.keys.toList())
        assertEquals("opened", answer["tab"])
        assertTrue(answer["message"].toString().startsWith("카드 5 가 인터랙티브(사람이 뷰어에서 조작 중일 수 있다)라 다른 카드는"))
        assertTrue(answer["message"].toString().endsWith("조작이 끝나면(focus에 index=5, off=true) 남은 것을 그린다"))
    }

    @Test fun `기다려도 그려지지 않을 카드가 남으면 다시 기다리라 하지 않고 조작을 끝내라 한다`() {
        val late = answer(board(listOf(card(0)), complete = false, interactive = 0))["message"].toString()
        val ended = answer(board(listOf(card(0)), complete = false, interactive = 0).copy(asidesEnded = true))
        assertTrue("다시 wait 하면 이어서 기다리고" in late, late)
        assertTrue("다시 wait 해도 그려지지 않는다" in ended["message"].toString(), "${ended["message"]}")
        assertTrue(ended["message"].toString().endsWith("조작이 끝나면(focus에 index=0, off=true) 남은 것을 그린다"))
        assertEquals(listOf(true, "BoardDone", 1, false), listOf("ok", "outcome", "exitCode", "complete").map(ended::get))
        assertFalse("message" in answer(board(listOf(card(0)), interactive = 0).copy(asidesEnded = true)))
    }

    @Test fun `옛 그림이 남은 보드는 그림이 모두 성공이어도 1 이다`() {
        val old = answer(board(listOf(card(0)), complete = false, interactive = 0))
        assertEquals(listOf(true, "BoardDone", 1), listOf("ok", "outcome", "exitCode").map(old::get))
        assertEquals(0, answer(board(listOf(card(0))))["exitCode"])
        assertEquals(1, answer(board(listOf(card(0).copy(ok = false))))["exitCode"])
    }

    @Test fun `기다리다 넘긴 답은 판정과 이유와 지금 탭을 싣는다`() {
        val late = answer(WaitResult.TimedOut("50ms 안에 보드를 다 그리지 못했다", 50, emptyMap(), null))
        assertEquals(mapOf("ok" to false, "outcome" to "TimedOut", "exitCode" to 1, "failure" to "TIMEOUT",
            "message" to "50ms 안에 보드를 다 그리지 못했다", "waitedMs" to 50L, "stale" to emptyMap<String, Any?>()) + tab, late)
    }
}
