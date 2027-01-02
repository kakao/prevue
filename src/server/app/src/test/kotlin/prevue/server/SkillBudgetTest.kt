package prevue.server

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.io.TempDir
import org.junit.jupiter.api.Test

class SkillBudgetTest {
    @TempDir lateinit var output: File

    @Test fun `스킬은 입구 하나이고 에이전트마다 20KB 이하다`() {
        val generate = ProcessBuilder("sh", "../../../tools/gen-agents.sh", "--product", output.path)
            .redirectErrorStream(true).start()
        val log = generate.inputStream.bufferedReader().use { it.readText() }
        assertEquals(0, generate.waitFor(), log)
        val over = listOf("claude", "codex", "agy").flatMap { root ->
            val sizes = File(output, root).listFiles { f -> f.isDirectory }.orEmpty()
                .associate { it.name to File(it, "SKILL.md").length() }
            assertEquals(setOf("prevue"), sizes.keys, "$root 에 입구 말고 다른 스킬이 있다")
            listOfNotNull("$root/prevue ${sizes.getValue("prevue")}B > $ENTRY_MAX".takeIf { sizes.getValue("prevue") > ENTRY_MAX })
        }
        assertTrue(over.isEmpty(), "스킬이 컨텍스트 예산을 넘었다. 에이전트별로 ${ENTRY_MAX}바이트 이하로 줄인다.\n" + over.joinToString("\n"))
    }

    private companion object {
        const val ENTRY_MAX = 20_000L
    }
}
