package prevue.inbound.http.controller.agent

import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import java.nio.charset.StandardCharsets.UTF_8
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.BuildChange
import prevue.domain.model.ReloadResult
import prevue.domain.model.ResourceKey
import prevue.domain.model.SourceChange
import prevue.json.Json
import prevue.server.fake.FakeResourceValues
import prevue.server.fake.Fixture
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.observedSource

class StaleAnswerTest {
    private val fx = Fixture(previews = 2)
    private val shared = fx.previewFile("Shared", 1)
    private val strings = fx.valuesFile(xml("A"))
    private val served = fx.served { fx.graph(hooks = it, resources = FakeResourceValues(hashMapOf(ResourceKey("string", "title", "") to "A"))) }
    private val uc = served.graph.also { it.resourcePatches.rememberValues() }

    @AfterEach fun down() = fx.close()

    private fun xml(title: String, more: String = "") = "<resources>\n    <string name=\"title\">$title</string>\n$more</resources>\n"

    private fun save(file: File, text: String): ReloadResult {
        file.writeText(text)
        file.setLastModified(file.lastModified() + 1_000)
        val change = SourceChange(listOf(file.observedSource()), file.lastModified(), System.currentTimeMillis(), System.nanoTime())
        return runBlocking { uc.hotReload.applySave(listOf(file.path), "watch", change) }
    }

    private fun post(path: String, body: Map<String, Any?>): Map<*, *> {
        val connection = URI("http://127.0.0.1:${served.port}$path").toURL().openConnection() as HttpURLConnection
        connection.requestMethod = "POST"
        connection.setRequestProperty("Content-Type", "application/json")
        connection.doOutput = true
        connection.outputStream.use { it.write(Json.str(body).toByteArray(UTF_8)) }
        val text = (if (connection.responseCode < 400) connection.inputStream else connection.errorStream).use { it.readBytes().toString(UTF_8) }
        connection.disconnect()
        return Json.parse(text) as Map<*, *>
    }

    private fun show(target: String = fx.file.path) = post("/show", mapOf("target" to target))

    private fun wait(file: File) = post("/wait", mapOf("files" to listOf(file.path), "timeout" to 5))

    private fun verdict(answer: Map<*, *>) = listOf("ok", "outcome", "exitCode", "rendered", "fresh").map { answer[it].toString() }

    private fun opened() {
        assertEquals(listOf("true", "BoardDone", "0", "true", "true"), verdict(show()))
        uc.workspace.awaitBoardFilled()
    }

    @Test fun `첫 열기에 빠진 시드를 알리고 고쳐 저장하면 모든 카드가 최신으로 돌아온다`() {
        fx.file.writeText(fx.file.readText().replace("Card0() {}", "Card0() { Shared0() }"))
        val built = System.currentTimeMillis() + 10_000
        shared.setLastModified(built + 1_000)
        fx.compiler.built = mapOf(":app" to built)
        fx.compiler.broken = setOf(shared)
        runBlocking { uc.watchers.noteBehindBuild() }
        assertEquals(setOf(shared.observedSource().id), uc.workspace.now.newFiles)

        val answer = show()
        assertEquals(listOf("false", "BoardDone", "1", "true", "null"), verdict(answer))
        assertEquals(listOf(listOf(fx.file, shared), listOf(fx.file)), fx.compiler.compiled.toList())
        val cards = answer["cards"] as List<*>
        assertEquals(2, cards.size)
        for (card in cards) {
            val fields = card as Map<*, *>
            assertEquals(true, fields["rendered"])
            assertTrue("fresh" in fields && fields["fresh"] == null)
        }
        val failure = uc.status.read().stale.getValue("compile")
        assertEquals(listOf(shared.path), failure.files)
        assertTrue(failure.message!!.text.contains(shared.path))
        assertEquals("CompileFailed", wait(shared)["outcome"])

        fx.compiler.broken = emptySet()
        assertTrue(save(shared, shared.readText() + "val fixed = 1\n") is ReloadResult.Rendered)
        assertEquals(listOf("true", "BoardDone", "0", "true", "true"), verdict(wait(shared)))
        assertTrue(uc.status.read().stale.isEmpty())
    }

    @Test fun `반영하지 못한 리소스 저장 뒤에는 어느 파일을 기다리거나 열어도 1 이다`() {
        opened()
        val missed = listOf("false", "BoardDone", "1", "true", "null")
        assertTrue(save(strings, xml("A", "    <style name=\"Big\"><item name=\"android:textSize\">12sp</item></style>\n")) is ReloadResult.ResourcesStale)
        assertEquals(missed, verdict(wait(strings)))
        assertEquals(missed, verdict(show()))
        assertTrue(save(fx.file, fx.file.readText() + "val added = 1\n") is ReloadResult.Rendered)
        assertEquals(missed, verdict(wait(fx.file)))

        val single = show(uc.workspace.now.current!!.fqn)
        assertEquals(listOf("false", "Done", "1", "true", "null"), verdict(single))
        val waited = wait(fx.file)
        assertEquals(missed, verdict(waited))
        for (answer in listOf(single, waited)) assertEquals(setOf("resources"), (answer["stale"] as Map<*, *>).keys)
        val drawn = listOf("false", "Done", "1", "true", "null")
        for (answer in listOf(post("/render", emptyMap()), post("/card", mapOf("index" to 0, "force" to true)))) assertEquals(drawn, verdict(answer))
        post("/focus", mapOf("index" to 0, "on" to true))
        val pressed = post("/touch", mapOf("x" to 1, "y" to 1))
        assertEquals(listOf(true, true, false), listOf("inputSent", "actionSucceeded", "ok").map(pressed::get))
        val sent = post("/touch", mapOf("x" to 1, "y" to 1, "noSettle" to true))
        assertEquals(listOf("true", "0", "null", "null"), listOf("ok", "exitCode", "rendered", "fresh").map { sent[it].toString() })
    }

    @Test fun `그림에 넣은 리소스 저장은 0 이다`() {
        opened()
        assertTrue(save(strings, xml("B")) is ReloadResult.Rendered)
        assertEquals(listOf("true", "BoardDone", "0", "true", "true"), verdict(wait(strings)))
        assertEquals(listOf("true", "Done", "0", "true", "true"), verdict(show(uc.workspace.now.current!!.fqn)))
    }

    @Test fun `expect 선언을 저장하면 그리지 않았으므로 1 이고 선언을 걷으면 0 이다`() {
        opened()
        val before = fx.file.readText()
        assertTrue(save(fx.file, before + "expect fun other(): String\n") is ReloadResult.NeedsGradleBuild)
        assertEquals(listOf("false", "BoardDone", "1", "true", "null"), verdict(wait(fx.file)))
        assertTrue(save(fx.file, before + "val added = 1\n") is ReloadResult.Rendered)
        assertEquals(listOf("true", "BoardDone", "0", "true", "true"), verdict(wait(fx.file)))
    }

    @Test fun `빌드 파일 변경과 연 전의 다른 파일 컴파일 실패는 낡음이 있어도 0 이다`() {
        opened()
        fx.compiler.ok = false
        runBlocking { uc.hotReload.applySave(listOf(fx.libFile.path), "test") }
        fx.compiler.ok = true
        fx.file.setLastModified(1_000)
        show()
        runBlocking { uc.externalBuilds.applyBuild(BuildChange(buildFiles = listOf(File(fx.root, "build.gradle.kts").path), outputsExist = true), done = true) }
        val answer = wait(fx.file)
        assertEquals(setOf("compile", "build-files"), (answer["stale"] as Map<*, *>).keys)
        assertEquals(listOf("true", "BoardDone", "0", "true", "true"), verdict(answer))
    }
}
