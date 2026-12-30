package prevue.infrastructure.controller.agent.verdict

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.BlockedRequest
import prevue.domain.model.Blocker
import prevue.domain.model.Tab
import prevue.domain.model.Vacancy
import prevue.domain.model.VacantTab
import prevue.infrastructure.controller.browser.BrowserStates
import prevue.infrastructure.json.Json
import prevue.server.fake.asSourceFile

class GuidanceTest {
    private val blockers = mapOf(
        Blocker.NothingShown to "show", Blocker.NoBoard to "show", Blocker.NotInteractive to "focus",
        Blocker.NothingToWait to "show", Blocker.WatchOff to "reload", Blocker.OutsideWatch(listOf("Lib.kt")) to "show",
    )

    private fun guidance(cause: Throwable): String {
        val reply = refused(cause)!!
        assertEquals(listOf(400, 1, false), listOf(reply.status, reply.exitCode, reply.body["ok"]))
        return reply.body["error"].toString()
    }

    @Test fun `막힌 요청은 에이전트에게 다음에 부를 도구를 알린다`() {
        for ((blocker, tool) in blockers) assertTrue(Regex("(?i)call $tool ").containsMatchIn(guidance(BlockedRequest(blocker))), "$blocker")
        assertTrue("Lib.kt" in guidance(BlockedRequest(Blocker.OutsideWatch(listOf("Lib.kt")))))
        assertNull(refused(IllegalArgumentException("x")))
    }

    @Test fun `빈 탭은 왜 비었는지와 다음에 할 일을 알린다`() {
        val file = File("/r/Cards.kt").asSourceFile()
        fun tab(why: Vacancy) = Tab(file.id.location, file, emptyMap(), null, seenAtMs = 1, vacant = why)
        assertTrue(guidance(VacantTab(tab(Vacancy.DELETED))).startsWith("Cards.kt was deleted"))
        assertTrue(guidance(VacantTab(tab(Vacancy.NO_PREVIEWS))).startsWith("Cards.kt has no @Preview function"))
    }

    @Test fun `같은 이유를 뷰어에는 도구 이름 없이 두 언어로 알린다`() {
        val tools = Regex("(?i)\\b(call|show|focus|reload)\\b|index=|on=true|--")
        for (language in listOf("en", "ko")) {
            val phrases = Json.parse(File("../../clients/viewer/assets/strings/$language.json").readText()) as Map<*, *>
            for (key in phrases.keys.filter { it.toString().startsWith("blocked.") }) {
                val said = phrases[key].toString()
                assertFalse(tools.containsMatchIn(said), "$language $key: $said")
            }
        }
        for (blocker in blockers.keys) assertTrue(BrowserStates.blockedText(blocker).text.isNotBlank())
        assertEquals("Lib.kt is outside the modules this viewer renders", BrowserStates.blockedText(Blocker.OutsideWatch(listOf("Lib.kt"))).text)
    }
}
