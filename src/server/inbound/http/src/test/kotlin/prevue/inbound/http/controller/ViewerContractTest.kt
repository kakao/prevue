package prevue.inbound.http.controller

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.inbound.http.controller.agent.command.COMMANDS
import prevue.inbound.http.controller.agent.command.CommandTable
import prevue.inbound.http.controller.agent.command.Runs
import prevue.inbound.http.controller.http.RequestAuth
import prevue.inbound.http.controller.http.failed

class ViewerContractTest {
    @Test fun viewerContractMatchesServer() {
        val file = File("../../../contract/viewer.json")
        val (status, error) = failed(IllegalArgumentException())
        val contract = mapOf(
            "signedPath" to RequestAuth.VIEWER,
            "inputFailure" to mapOf("status" to status, "fields" to error.keys.toList()),
            "routes" to ViewerRoute.entries.map(::route),
        )
        val generated = CommandTable.pretty(contract, "") + "\n"
        if (System.getProperty("prevue.contract.update") == "true") file.writeText(generated)
        assertTrue(file.isFile, "$file 이 없다 — ./gradlew :inbound:http:test -PcontractUpdate=true")
        assertEquals(generated, file.readText(), "./gradlew :inbound:http:test -PcontractUpdate=true")
    }

    @Test fun viewerRoutesAreDistinctFromAgentCommands() {
        val commands = COMMANDS.mapNotNull { it.runs as? Runs.Route }.map { it.path }.toSet()
        for (route in ViewerRoute.entries) {
            assertTrue(route.path !in commands, route.path)
            assertEquals(route.fields.size, route.fields.distinctBy { it.name }.size, route.path)
        }
    }

    private fun route(route: ViewerRoute): Map<String, Any?> {
        val inputs = route.fields.associate { field ->
            field.name to mapOf(
                "type" to field.type,
                "optional" to true.takeUnless { field.required },
                "nullable" to true.takeIf { field.nullable },
                "choices" to field.choices.ifEmpty { null },
            ).filterValues { it != null }
        }
        return mapOf(
            "name" to route.name.lowercase(),
            "method" to route.verb.method,
            "path" to route.path,
            (if (route.verb == ViewerMethod.POST) "body" else "query") to inputs.ifEmpty { null },
            "variants" to route.variants.map { variant ->
                mapOf("required" to variant.required.name, "optional" to variant.optional.map { it.name })
            }.ifEmpty { null },
            "reply" to route.reply.name.lowercase(),
            "completion" to route.reply.completion,
        ).filterValues { it != null }
    }
}
