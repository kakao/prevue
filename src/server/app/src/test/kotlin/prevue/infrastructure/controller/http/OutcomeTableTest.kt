package prevue.infrastructure.controller.http

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.infrastructure.json.Json

class OutcomeTableTest {
    private val dir = File("src/test/contract")
    private val daemonOutcomes = setOf("BoardDone", "Single", "CompileFailed", "TimedOut")
    private val daemonJudges = setOf("wait")

    private fun rows(): List<Map<String, String>> {
        val lines = File(dir, "outcomes.tsv").readLines().filter { it.isNotBlank() }
        val header = lines.first().split("\t")
        return lines.drop(1).map { line -> header.zip(line.split("\t")).toMap() }
    }

    @Suppress("UNCHECKED_CAST")
    private fun contract(name: String): Map<String, Any?> = Json.parse(File(dir, "$name.json").readText()) as Map<String, Any?>

    @Test fun `데몬 줄마다 계약의 판정 · 상태 · changed 가 표와 같다`() {
        val daemonRows = rows().filter { it["side"] == "daemon" }
        assertTrue(daemonRows.isNotEmpty())
        for (row in daemonRows) {
            val scenario = row.getValue("scenario")
            val recorded = contract(row.getValue("input"))
            assertEquals(row.getValue("http").toInt(), (recorded["status"] as Number).toInt(), scenario)
            @Suppress("UNCHECKED_CAST")
            val example = recorded["example"] as Map<String, Any?>
            val expected = row.getValue("outcome").takeIf { row["command"] in daemonJudges && it in daemonOutcomes }
            assertEquals(expected, example["outcome"], scenario)
            val changed = row.getValue("changed")
            if (changed == "-") continue
            @Suppress("UNCHECKED_CAST")
            val cards = example["cards"] as? List<Map<String, Any?>>
            val seen = cards?.map { it["changed"] } ?: listOf(example["changed"])
            assertEquals(changed.split(",").map { it == "true" }, seen, scenario)
        }
    }
}
