package prevue.infrastructure.controller.cli.command

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class CommandListTest {
    private val bodies = File("help")
    private val table = File("../../contract/commands.json")
    private val help = File("../../clients/cli/help")
    private val update = System.getProperty("prevue.contract.update") == "true"

    private fun generated(): Map<File, String> {
        val topics = COMMANDS.associate { File(help, "${it.name}.txt") to CommandTable.help(it, File(bodies, "${it.name}.txt").readText()) }
        return topics + mapOf(
            table to CommandTable.json(COMMANDS),
            File(help, "index.txt") to CommandTable.index(COMMANDS, File(bodies, "index.txt").readText()),
            File(help, "failures.txt") to File(bodies, "failures.txt").readText(),
        )
    }

    @Test fun `명령 표와 도움말이 선언에서 만든 것과 같다`() {
        val files = generated()
        if (update) files.forEach { (file, text) -> file.apply { parentFile.mkdirs() }.writeText(text) }
        for ((file, text) in files) {
            assertTrue(file.isFile, "$file 이 없다 — ./gradlew :api:test -PcontractUpdate=true")
            assertEquals(text, file.readText(), "$file 이 선언과 다르다 — ./gradlew :api:test -PcontractUpdate=true")
        }
    }

    @Test fun `선언에 없는 명령의 글이 남지 않는다`() {
        val topics = COMMANDS.map { "${it.name}.txt" }.toSet() + setOf("index.txt", "failures.txt")
        for (folder in listOf(bodies, help)) assertEquals(topics, folder.listFiles { file -> file.isFile }.orEmpty().map { it.name }.toSet(), "$folder")
    }

    @Test fun `인자마다 사용법에 나온다`() {
        for (command in COMMANDS) {
            val shown = command.forms.flatMap { form -> form.items.flatMap { it.args } }.toSet()
            assertEquals(emptyList<String>(), command.args.filterNot { it in shown }.map { it.name }, command.name)
        }
    }

    @Test fun `이름과 주소가 겹치지 않는다`() {
        assertEquals(COMMANDS.map { it.name }.distinct(), COMMANDS.map { it.name })
        val routes = COMMANDS.mapNotNull { it.runs as? Runs.Route }
        assertEquals(routes.distinct(), routes)
        for (command in COMMANDS) {
            val names = (command.args + Shared.args).map { it.name }
            assertEquals(names.distinct(), names, command.name)
        }
    }
}
