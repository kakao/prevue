package prevue.infrastructure.controller.agent.verdict

import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.ActionOutcome
import prevue.domain.model.InputDelivery
import prevue.domain.model.Container
import prevue.domain.model.FailureKind
import prevue.domain.model.FocusResult
import prevue.domain.model.Miss
import prevue.domain.model.PreviewSpec
import prevue.domain.model.RenderArtifact
import prevue.domain.model.RenderOutput
import prevue.domain.model.ScrollResult
import prevue.domain.model.Shot
import prevue.domain.model.ShowResult
import prevue.domain.model.TouchResult
import prevue.domain.model.TextEntry
import prevue.domain.model.TypeResult
import prevue.domain.policy.StaleReasons
import prevue.infrastructure.controller.agent.command.Focus
import prevue.infrastructure.controller.agent.command.Scroll
import prevue.infrastructure.controller.agent.command.Touch
import prevue.infrastructure.controller.agent.command.Type
import prevue.infrastructure.controller.http.mapper.toJson

class ActionAnswerTest {
    private val output = RenderOutput(
        true, PreviewSpec("com.x.A", "A", emptyMap(), null, 0), RenderArtifact("/out/A.png", "A.png"), null,
        10, 20, 1, 2, "SUCCESS", null, null, false,
    )
    private val shown = ShowResult(Shot(output, null, 3, "test", 7), emptyMap())
    private val failed = shown.copy(shot = shown.shot.copy(out = output.copy(
        ok = false, image = null, thumbnail = null, status = "ERROR", failure = FailureKind.EXCEPTION,
    )))
    private val container = Container(null, listOf(0, 0, 10, 20), "vertical")

    private fun Map<String, Any?>.checkResult(ok: Boolean, action: Boolean?, rendered: Boolean?, fresh: Boolean?, exit: Int = if (ok) 0 else 1) {
        assertEquals(ok, getValue("ok"))
        assertEquals(action, getValue("actionSucceeded"))
        assertEquals(rendered, getValue("rendered"))
        assertEquals(fresh, getValue("fresh"))
        assertEquals(exit, getValue("exitCode"))
    }

    @Test fun `focus 는 켤 때만 최신 그림이 필요하다`() {
        val on = Verdict.of(Focus, FocusResult.On(2, failed, null).reply())
        on.checkResult(ok = false, action = true, rendered = false, fresh = null)
        assertEquals(true, on["interactive"])
        assertEquals("EXCEPTION", on["failure"])
        val off = Verdict.of(Focus, FocusResult.Off(2).reply())
        off.checkResult(ok = true, action = true, rendered = null, fresh = null)
        assertEquals(false, off["interactive"])
        assertEquals(2, off["focus"])
    }

    @Test fun `touch 는 대기 없이 보냈거나 겨냥이 빗나가면 후속 그림이 없다`() {
        val sent = Verdict.of(Touch, TouchResult.Sent("tap", 1, 2, "test").reply())
        sent.checkResult(ok = true, action = true, rendered = null, fresh = null)
        assertEquals(true, sent["inputSent"])
        assertEquals(false, sent["settled"])
        val missed = Verdict.of(Touch, TouchResult.Missed(Miss.Missing("A.kt:4")).reply())
        missed.checkResult(ok = false, action = false, rendered = null, fresh = null)
        assertEquals(false, missed["inputSent"])
        val choice = TouchResult.Missed(Miss.Choose("A.kt:4", emptyList())).reply()
        assertEquals(409, choice.status)
        Verdict.of(Touch, choice).checkResult(ok = false, action = false, rendered = null, fresh = null, exit = 2)
    }

    @Test fun `scroll 은 정상 그림에서도 목표가 없으면 실패하고 그림이 실패하면 찾았는지 모른다`() {
        val scroll = ScrollResult.Settled(shown, inputSent = true, container, moved = true, target = ActionOutcome.FAILED)
        val missed = scroll.reply()
        assertEquals(404, missed.status)
        val answer = Verdict.of(Scroll, missed)
        answer.checkResult(ok = false, action = false, rendered = true, fresh = true)
        assertEquals(null, answer.getValue("found"))
        assertEquals("/A.png?t=7", answer["imageUrl"])
        assertEquals(true, scroll.toJson()["ok"])
        val broken = scroll.copy(result = failed, target = ActionOutcome.UNKNOWN).reply()
        assertEquals(422, broken.status)
        val judged = listOf("ok", "exitCode", "rendered", "fresh", "inputSent", "actionSucceeded")
        assertEquals(judged, Verdict.of(Scroll, broken).keys.take(judged.size))
        Verdict.of(Scroll, broken).checkResult(ok = false, action = null, rendered = false, fresh = null)
    }

    @Test fun `입력 전 실패의 진단은 남기고 후속 그림은 미시도다`() {
        val touch = TouchResult.Settled(failed, inputSent = false)
        val scroll = ScrollResult.Settled(failed, inputSent = false, container = null, moved = false)
        val type = TypeResult.Settled(failed, commit = null)
        for (reply in listOf(touch.reply(), scroll.reply(), type.reply())) {
            assertEquals(422, reply.status)
            assertEquals("EXCEPTION", reply.body["failure"])
            assertEquals(false, reply.body["inputSent"])
            assertEquals(null, reply.body.getValue("rendered"))
            assertEquals(null, reply.body.getValue("fresh"))
        }
    }

    @Test fun `글자를 보낸 뒤 실패한 경우와 전달 여부를 모르는 오류를 구분한다`() {
        for ((delivery, sent) in listOf(InputDelivery.UNKNOWN to null, InputDelivery.SENT to true)) {
            val result = TypeResult.InputFailed("입력 처리 오류", delivery)
            val answer = Verdict.of(Type, result.reply())
            answer.checkResult(ok = false, action = false, rendered = null, fresh = null)
            assertEquals(sent, answer.getValue("inputSent"))
            assertEquals("입력 처리 오류", answer["error"])
        }
    }

    @Test fun `type 은 필드 없음과 그림 실패와 저장 반영을 모르는 경우를 구분한다`() {
        val missing = Verdict.of(Type, TypeResult.NoField("no focus").reply())
        missing.checkResult(ok = false, action = false, rendered = null, fresh = null)
        assertEquals("no focus", missing["why"])
        val typed = TypeResult.Settled(failed, TextEntry.Commit.ACCEPTED)
        Verdict.of(Type, typed.reply()).checkResult(ok = false, action = true, rendered = false, fresh = null)
        val stale = mapOf("resources" to StaleReasons.resources(Instant.EPOCH, listOf("icon.png"), null))
        val uncertain = Verdict.of(Type, typed.copy(result = shown.copy(stale = stale)).reply())
        uncertain.checkResult(ok = false, action = true, rendered = true, fresh = null)
        assertTrue("resources" in (uncertain["stale"] as Map<*, *>))
        Verdict.of(Type, typed.copy(result = shown).reply()).checkResult(ok = true, action = true, rendered = true, fresh = true)
    }
}
