package prevue.infrastructure.controller.agent.verdict

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.BoardView
import prevue.domain.model.CardView
import prevue.domain.model.CompileResult
import prevue.domain.model.FailureKind
import prevue.domain.model.PreviewSpec
import prevue.domain.model.ReloadResult
import prevue.domain.model.RenderArtifact
import prevue.domain.model.RenderOutput
import prevue.domain.model.Shot
import prevue.domain.model.ShowResult
import prevue.domain.model.StaleReason
import prevue.domain.model.Verbatim
import prevue.domain.model.WaitResult
import prevue.infrastructure.controller.agent.command.Show
import prevue.infrastructure.controller.agent.command.Wait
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

    private fun cards(answer: Map<*, *>) = (answer["cards"] as List<*>).map { it as Map<*, *> }

    private val preview = PreviewSpec("demo.A", "A", emptyMap(), file.asSourceFile().id, 0)
    private val output = RenderOutput(true, preview, card(0).image, null, 100, 100, 1, 1, "SUCCESS", null, null, false)
    private val reason = StaleReason(listOf("A.kt"), Verbatim("저장 미반영"), Verbatim("다시 빌드"), "now")

    private fun assessed(result: WaitResult) = Verdict.of(Wait, result.reply(tab, detail = false, includeAssessment = true))

    private fun facts(body: Map<*, *>): List<Any?> {
        assertTrue("rendered" in body && "fresh" in body)
        return listOf(body["rendered"], body["fresh"])
    }

    @Test fun `같은 그림은 바로 열거나 한 장과 보드를 기다려도 성공과 최신성이 같다`() {
        val resources = mapOf("resources" to reason.copy(missesSave = true))
        val failed = output.copy(ok = false, image = null, thumbnail = null, failure = FailureKind.EXCEPTION)
        for ((out, stale, expected) in listOf(
            Triple(output, emptyMap(), listOf(true, true)),
            Triple(output, resources, listOf(true, null)),
            Triple(failed, emptyMap(), listOf(false, null)),
        )) {
            val shown = ShowResult(Shot(out, null, 1, "agent", 1), stale)
            val immediate = shown.reply(includeAssessment = true)
            val single = WaitResult.Single(shown, 5).reply(tab, detail = false, includeAssessment = true)
            val done = board(listOf(card(0).copy(ok = out.ok, image = out.image, failure = out.failure))).copy(stale = stale)
            assertEquals(if (out.ok) 200 else 422, immediate.status)
            assertEquals(immediate.status, single.status)
            val answers = listOf(Verdict.of(Show, immediate), Verdict.of(Wait, single), assessed(done))
            for (body in answers) {
                assertEquals(expected, facts(body))
                assertEquals(expected.last() == true, body["ok"])
                assertEquals(if (expected.last() == true) 0 else 1, body["exitCode"])
                if (stale.isNotEmpty()) assertEquals(stale.keys, (body["stale"] as Map<*, *>).keys)
            }
            assertEquals(expected, facts(cards(answers.last()).single()))
        }
    }

    @Test fun `옆 카드가 저장 전 그림이면 조작을 끝내야 하는지와 함께 실패를 답한다`() {
        val result = board(listOf(card(3).copy(stale = true, gen = 0), card(1)), complete = false, interactive = 1)
        for (ended in listOf(false, true)) {
            val waiting = result.copy(asidesEnded = ended)
            val body = assessed(waiting)
            assertEquals(listOf(false, "BoardDone", 1), Verdict.HEAD.map(body::get))
            assertEquals(listOf(true, false), facts(body))
            assertEquals(listOf(listOf(true, false), listOf(true, true)), cards(body).map(::facts))
            assertEquals(answer(waiting)["message"], body["message"])
            assertEquals(body, Verdict.of(Show, waiting.reply(tab, detail = false, includeAssessment = true)))
        }
    }

    @Test fun `그리기 전 컴파일 실패와 대기 시간 초과는 실패한 그림과 구별한다`() {
        val compile = CompileResult(false, "ERROR", "unresolved", 1, emptyList())
        val failed = ReloadResult.CompileFailed(preview, compile, emptyMap(), 1, "save", null)
        val error = WaitResult.CompileFailed(failed, 5, mapOf("compile" to reason))
        val late = WaitResult.TimedOut("compile", 5, emptyMap(), null)
        for (result in listOf(error, late, WaitResult.Single(null, 5), WaitResult.Single(failed, 5))) {
            val body = assessed(result)
            assertEquals(listOf(null, null), facts(body))
            assertEquals(false, body["ok"])
            assertEquals(1, body["exitCode"])
        }
        assertEquals("CompileFailed", assessed(error)["outcome"])
        assertEquals(setOf("compile"), (assessed(error)["stale"] as Map<*, *>).keys)
        assertEquals("TimedOut", assessed(late)["outcome"])
    }

    @Test fun `보드 시간 초과는 확인한 카드만 싣고 빌드 대기 중인 이전 보드는 이번 결과로 세지 않는다`() {
        val partial = listOf(card(2), card(0).copy(ok = false, image = null), card(1).copy(ok = null, rendered = false, image = null))
        val board = BoardView(file.asSourceFile(), 0, 1, partial, emptyList())
        val late = WaitResult.TimedOut("board", 5, emptyMap(), board)
        val body = assessed(late)
        assertEquals(listOf(false, null), facts(body))
        val unknown = listOf(null, null)
        assertEquals(listOf(listOf(true, true), listOf(false, null), unknown), cards(body["board"] as Map<*, *>).map(::facts))
        val pending = assessed(late.copy(stale = mapOf("build" to reason.copy(pending = true))))
        assertEquals(unknown, facts(pending))
        assertEquals(List(3) { unknown }, cards(pending["board"] as Map<*, *>).map(::facts))
        val blocked = late.copy(compileBlocked = true)
        assertEquals(answer(late), answer(blocked))
        assertEquals(unknown, facts(assessed(blocked)))
        assertEquals(List(3) { unknown }, cards(assessed(blocked)["board"] as Map<*, *>).map(::facts))
        val finished = assessed(late.copy(board = board.copy(cards = listOf(card(0)))))
        assertEquals(listOf(true, true), facts(finished))
        assertEquals(listOf(false, "TimedOut", 1), Verdict.HEAD.map(finished::get))
    }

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
