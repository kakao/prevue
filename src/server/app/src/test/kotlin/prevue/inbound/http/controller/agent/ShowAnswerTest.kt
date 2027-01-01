package prevue.inbound.http.controller.agent

import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import java.nio.charset.StandardCharsets.UTF_8
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.json.Json
import prevue.server.fake.Fixture
import prevue.server.fake.observedSource

class ShowAnswerTest {
    private val fx = Fixture(previews = 2)

    @AfterEach fun down() = fx.close()

    private fun post(port: Int, path: String, body: Map<String, Any?>): Map<*, *> {
        val connection = URI("http://127.0.0.1:$port$path").toURL().openConnection() as HttpURLConnection
        connection.requestMethod = "POST"
        connection.setRequestProperty("Content-Type", "application/json")
        connection.doOutput = true
        connection.outputStream.use { it.write(Json.str(body).toByteArray(UTF_8)) }
        val text = (if (connection.responseCode < 400) connection.inputStream else connection.errorStream).use { it.readBytes().toString(UTF_8) }
        connection.disconnect()
        return Json.parse(text) as Map<*, *>
    }

    @Test fun `show 는 시간을 주지 않아도 보드를 다 그린 뒤 카드로 답한다`() {
        val served = fx.served()
        val answer = post(served.port, "/show", mapOf("target" to fx.file.path))
        assertEquals(listOf("BoardDone", "0", "true", "true", "opened"), listOf("outcome", "exitCode", "rendered", "fresh", "tab").map { answer[it].toString() })
        assertEquals(2, (answer["cards"] as List<*>).size)
        assertEquals("cards", answer.keys.last())
    }

    @Test fun `감시를 끈 서버에서 show 는 답하고 wait 는 거절한다`() {
        val served = fx.served { fx.graph(watchRoots = false, hooks = it) }
        assertEquals("BoardDone", post(served.port, "/show", mapOf("target" to fx.file.path))["outcome"])
        val waited = post(served.port, "/wait", mapOf("files" to listOf(fx.file.path)))
        assertEquals("Failed", waited["outcome"])
        assertEquals("File watching is off, so saves aren't picked up — call reload to redraw", waited["error"])
        assertTrue("rendered" in waited && "fresh" in waited)
    }

    @Test fun `띄울 때 그리는 보드는 첫 show 가 다시 그리지 않고 받아 간다`() {
        val served = fx.served()
        served.graph.firstShow.expect(fx.file.path, null)
        val answer = runBlocking {
            val asked = async(kotlinx.coroutines.Dispatchers.IO) { post(served.port, "/show", mapOf("target" to fx.file.path)) }
            served.graph.firstShow.draw(0)
            asked.await()
        }
        assertEquals("BoardDone", answer["outcome"])
        val drawn = fx.renderer.shown.size
        assertEquals(2, drawn)
        post(served.port, "/show", mapOf("target" to fx.file.path))
        assertTrue(fx.renderer.shown.size > drawn)
    }

    @Test fun `띄울 때 그린 보드를 다른 파일이나 파라미터를 준 show 는 받지 않는다`() {
        val served = fx.served()
        val other = fx.previewFile("Other")
        served.graph.firstShow.expect(fx.file.path, null)
        runBlocking { served.graph.firstShow.draw(0) }
        assertEquals(other.canonicalPath, post(served.port, "/show", mapOf("target" to other.path))["file"])
        assertEquals("switched", post(served.port, "/show", mapOf("target" to fx.file.path))["tab"])
    }

    @Test fun `띄울 때 그릴 파일이 없으면 첫 show 가 그 이유를 답한다`() {
        val served = fx.served()
        val none = File(fx.root, "None.kt").path
        served.graph.firstShow.expect(none, null)
        val failed = runBlocking { runCatching { served.graph.firstShow.draw(0) } }
        assertTrue(failed.isFailure)
        val answer = post(served.port, "/show", mapOf("target" to none))
        assertEquals(listOf(false, "Failed"), listOf(answer["ok"], answer["outcome"]))
        assertFalse("cards" in answer)
    }

    @Test fun `빌드 안내와 함께 컴파일한 다른 파일의 실패는 show와 wait 모두 먼저 알린다`() {
        fx.file.appendText("actual fun platform() = 1\n")
        val seed = fx.previewFile("Seed")
        fx.compiler.unbuilt = setOf("demo.CardsKt")
        fx.compiler.built = mapOf(":app" to seed.lastModified() - 60_000)
        fx.compiler.ok = false
        val served = fx.served()
        served.graph.workspace.noteCreated(listOf(seed.observedSource().id), emptyList())
        val show = post(served.port, "/show", mapOf("target" to fx.file.path))
        val wait = post(served.port, "/wait", mapOf("files" to listOf(fx.file.path), "timeout" to 1))
        for (answer in listOf(show, wait)) {
            assertEquals("CompileFailed", answer["outcome"])
            assertEquals("COMPILE", answer["failure"])
            assertEquals(setOf("expect-actual", "compile"), (answer["stale"] as Map<*, *>).keys)
        }
        assertTrue(fx.renderer.shown.isEmpty())
    }

    @Test fun `클래스 없는 actual 파일을 처음 열거나 기다리면 실패나 그림 없이 빌드 필요로 답한다`() {
        fx.file.appendText("actual fun platform() = 1\n")
        fx.compiler.unbuilt = setOf("demo.CardsKt")
        val served = fx.served()
        served.graph.firstShow.expect(fx.file.path, null)
        runBlocking { served.graph.firstShow.draw(0) }
        val show = post(served.port, "/show", mapOf("target" to fx.file.path))
        val wait = post(served.port, "/wait", mapOf("files" to listOf(fx.file.path), "timeout" to 1))
        for (answer in listOf(show, wait)) {
            assertEquals("BoardDone", answer["outcome"])
            assertEquals("1", answer["exitCode"].toString())
            assertEquals(setOf("expect-actual"), (answer["stale"] as Map<*, *>).keys)
            assertTrue(answer["rendered"] == null && answer["fresh"] == null)
            val cards = answer["cards"] as List<*>
            assertEquals(2, cards.size)
            assertTrue(cards.all { it is Map<*, *> && "failure" !in it && "image" !in it })
        }
        assertTrue(fx.renderer.shown.isEmpty())
    }
}
