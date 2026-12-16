package prevue.infrastructure.controller.cli.verdict

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.ComposableDefinition
import prevue.application.domain.model.ComposablePreview
import prevue.application.domain.model.ComposablePreviews
import prevue.infrastructure.controller.cli.command.Card
import prevue.infrastructure.controller.cli.command.Previews
import prevue.infrastructure.controller.cli.command.Reload
import prevue.infrastructure.controller.cli.command.Status
import prevue.server.fake.asSourceFile

class VerdictTest {
    private val definition = ComposableDefinition(File("/r/lib/Badge.kt").asSourceFile())
    private val preview = ComposablePreview("demo.BadgesKt.BadgePreview", "BadgePreview", File("/r/app/Badges.kt").asSourceFile())

    private fun outcome(body: Map<String, Any?>, status: Int = 200) = Verdict.of(Card, Reply(status, body))["outcome"]

    private fun found(definitions: Int, previews: Int) =
        Verdict.of(Previews, composablePreviews("lib.Badge", ComposablePreviews("Badge", List(definitions) { definition }, List(previews) { preview }), "/r"))

    @Test fun `결과를 갈래로 나눈다`() {
        assertEquals("Done", outcome(mapOf("ok" to true)))
        assertEquals("Failed", outcome(mapOf("ok" to false, "error" to "없다"), 400))
        assertEquals("Pending", outcome(mapOf("ok" to true, "pending" to true)))
        assertEquals("Skipped", outcome(mapOf("ok" to false, "skipped" to "interactive"), 409))
        assertEquals("CompileFailed", outcome(mapOf("ok" to false, "failure" to "COMPILE"), 422))
        assertEquals("CompileFailed", outcome(mapOf("ok" to true, "compile" to mapOf("ok" to false))))
    }

    @Test fun `판정이 앞에 오고 나머지는 순서를 지킨다`() {
        val body = mapOf("files" to listOf("/a"), "ok" to false, "message" to "x")
        assertEquals(listOf("ok", "outcome", "exitCode", "files", "message"), Verdict.of(Reload, Reply(422, body)).keys.toList())
    }

    @Test fun `갈래가 없는 명령은 종료 코드만 싣는다`() {
        assertEquals(mapOf("exitCode" to 0, "module" to ":app"), Verdict.of(Status, Reply(200, mapOf("module" to ":app"))))
        assertEquals(2, Verdict.of(Status, Reply(409, emptyMap(), CHOOSE))["exitCode"])
    }

    @Test fun `부르는 Preview 를 찾으면 0 이고 정의가 여럿이면 고르게 한다`() {
        val one = found(1, 1)
        assertEquals(listOf("ok", "exitCode", "of", "definitions", "previews"), one.keys.toList())
        assertEquals(0, one["exitCode"])
        val many = found(2, 1)
        assertEquals(0, many["exitCode"])
        assertTrue(many["message"].toString().contains("let them choose"))
    }

    @Test fun `못 찾으면 1 이고 정의가 있는지로 할 말이 다르다`() {
        val defined = found(1, 0)
        assertEquals(listOf(false, 1), listOf(defined["ok"], defined["exitCode"]))
        assertTrue(defined["message"].toString().startsWith("No @Preview calls Badge directly"))
        assertTrue(found(0, 0)["message"].toString().startsWith("No @Composable named Badge"))
    }

    @Test fun `색인을 훑는 중이면 3 이다`() {
        val pending = Verdict.of(Previews, composablePreviews("Badge", null, "/r"))
        assertEquals(listOf(false, 3, false), listOf(pending["ok"], pending["exitCode"], pending["ready"]))
        assertFalse("previews" in pending)
    }
}
