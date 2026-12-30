package prevue.infrastructure.controller.agent

import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import java.net.URLEncoder
import java.nio.charset.StandardCharsets.UTF_8
import java.nio.file.Files
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.assertThrows
import prevue.infrastructure.controller.http.HttpReply
import prevue.infrastructure.controller.http.HttpRequest
import prevue.infrastructure.json.Json
import prevue.domain.model.RenderFact.NO
import prevue.domain.model.RenderFact.UNKNOWN
import prevue.domain.model.RenderFact.YES
import prevue.domain.model.RenderState
import prevue.domain.model.LiveTree
import prevue.domain.model.ViewNode
import prevue.server.fake.FakeClock
import prevue.server.fake.Fixture
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.awaitUntil

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AgentEndpointTest {
    private val fx = Fixture(previews = 2)
    private val served = fx.served { fx.graph(clock = FakeClock(start = fx.file.lastModified()), hooks = it, quietMs = 60_000) }
    private val port = served.port
    private val uc = served.graph
    private val server = uc.entryPoints

    @BeforeAll fun up() {
        post("/show", mapOf("target" to fx.file.path, "by" to "agent"))
        uc.workspace.awaitBoardFilled()
    }

    @AfterAll fun down() { runBlocking { server.stop() }; fx.close() }

    @Test fun `같은 보드를 열고 기다리면 공개 판정과 카드 형식이 같다`() {
        val shown = post("/show", mapOf("target" to fx.file.path))
        val waited = post("/wait", mapOf("files" to listOf(fx.file.path), "timeout" to 5))
        for ((code, json) in listOf(shown, waited)) {
            assertEquals(200, code, json.toString())
            val body = json as Map<*, *>
            assertEquals(listOf("true", "BoardDone", "0", "true", "true"), listOf("ok", "outcome", "exitCode", "rendered", "fresh").map { body[it].toString() })
            assertFalse("complete" in body)
            val cards = body["cards"] as List<*>
            assertEquals(2, cards.size)
            for (card in cards) {
                assertEquals(listOf(true, true), listOf("rendered", "fresh").map((card as Map<*, *>)::get))
                assertFalse("ok" in card || "stale" in card)
            }
        }
    }

    @Test fun `빠진 인자는 400으로 무엇이 필요한지 답한다`() {
        fun error(path: String, body: Map<String, Any?>): Pair<Int, String> =
            request("POST", path, body).let { (code, json) -> code to (json as Map<*, *>)["error"].toString() }
        val path = fx.file.path
        assertEquals(400 to "java.lang.IllegalArgumentException: target(파일 경로 또는 FQN)이 필요하다", error("/show", emptyMap()))
        assertEquals(400 to "java.lang.IllegalArgumentException: target(파일 경로 또는 FQN)이 필요하다", error("/close", mapOf("fqn" to "demo.X")))
        assertEquals(400 to "java.lang.IllegalArgumentException: file(풀패스)이 필요하다", error("/selection", mapOf("file" to " ", "line" to 3)))
        assertEquals(400 to "java.lang.IllegalArgumentException: line이 필요하다", error("/selection", mapOf("file" to path, "line" to 0)))
        assertEquals(400 to "java.lang.IllegalArgumentException: file 또는 of가 필요하다", error("/previews", emptyMap()))
    }

    @Test fun `focus 를 끄면서 크기나 시스템 UI를 주면 400으로 on=true와 함께 주라고 답한다`() {
        val sized = request("POST", "/focus", mapOf("index" to 0, "off" to true, "size" to "320x640"))
        val bars = request("POST", "/focus", mapOf("index" to 0, "off" to true, "systemUi" to "off"))
        for ((code, json) in listOf(sized, bars)) {
            assertEquals(400, code)
            assertTrue((json as Map<*, *>)["error"].toString().contains("on=true와 함께"))
        }
    }

    @Test fun `서버 없이 요청 값만으로 결과를 돌려준다`() = runBlocking {
        val endpoint = uc.endpoints.filterIsInstance<AgentEndpoint>().single()
        suspend fun reply(method: String, path: String, body: String = "") = endpoint.route(HttpRequest(method, path) { body.toByteArray() })
        suspend fun json(method: String, path: String, body: String = "") =
            (reply(method, path, body) as HttpReply.Json).let { it.code to it.value as Map<*, *> }

        assertEquals(200, json("GET", "/identity").first)
        assertEquals(200, json("GET", "/status").first)
        for (body in listOf("{}", "{broken", "[1]")) {
            val (code, refused) = json("POST", "/show", body)
            assertEquals(400, code, body)
            assertEquals(1, refused["exitCode"], body)
        }
        assertNull(reply("GET", "/show"))
        assertNull(reply("GET", "/viewer/state"))
        assertEquals("file(풀패스)이 필요하다", assertThrows<IllegalArgumentException> { reply("POST", "/selection", "{}") }.message)
    }

    @Test fun `status 와 board 는 메서드를 가리지 않는다`() {
        val status = request("POST", "/status", emptyMap())
        assertEquals(200, status.first)
        val body = status.second as Map<*, *>
        assertEquals(port, (body["port"] as Number).toInt())
        assertEquals("http://127.0.0.1:$port/", body["viewer"])
        assertTrue("root" in body)
        assertTrue("version" in body)
        assertEquals(200, request("POST", "/board", emptyMap()).first)
    }

    @Test fun `작업 줄이 바쁘면 status 는 기다리지 않고 busy 를 싣고 비면 싣지 않는다`() {
        val held = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val holding = fx.scope.launch { uc.workspace.exclusive { held.complete(Unit); release.await() } }
        try {
            runBlocking { held.await() }
            val waiting = status()
            assertEquals(true, waiting["busy"])
            assertEquals("busy", waiting.keys.first { it != "ok" && it != "exitCode" })
        } finally { release.complete(Unit); runBlocking { holding.join() } }
        assertFalse("busy" in status())
    }

    @Test fun `갤러리 카드가 엔진 줄을 쓰는 동안에도 status 는 기다리지 않고 busy 를 싣는다`() {
        val gate = CountDownLatch(1)
        val other = File(fx.srcRoot, "demo/Gallery.kt").apply { writeText(fx.file.readText()) }
        fx.renderer.asideEntered.drainPermits()
        fx.renderer.asideGate = gate
        val drawing = CompletableFuture.supplyAsync { request("GET", "/gallery/card?file=" + URLEncoder.encode(other.path, UTF_8), null) }
        try {
            assertTrue(fx.renderer.asideEntered.tryAcquire(5, TimeUnit.SECONDS))
            assertEquals(true, status()["busy"])
        } finally {
            fx.renderer.asideGate = null
            gate.countDown()
            drawing.get(5, TimeUnit.SECONDS)
            other.delete()
        }
        assertFalse("busy" in status())
    }

    @Test fun `카드 쓰기 실패는 캐시와 보드에서도 실패다`() {
        val index = 1
        val body = mapOf("index" to index)
        val id = uc.workspace.now.board!!.cards[index].spec.previewId
        fx.renderer.writeThrows = id to java.io.IOException("disk full")
        try {
            val (firstCode, first) = post("/card", body + ("force" to true))
            assertEquals(422, firstCode)
            assertEquals(false, (first as Map<*, *>)["ok"])
            val (cachedCode, cached) = post("/card", body)
            assertEquals(422, cachedCode)
            assertEquals(true, (cached as Map<*, *>)["cached"])
            assertEquals(false, cached["ok"])
            for (answer in listOf(first, cached)) assertEquals(listOf("false", "null", "1"), listOf("rendered", "fresh", "exitCode").map { answer[it].toString() })
            val card = runBlocking { uc.boards.drawCardSnapshot(index, false, "test") }
            assertFalse(card.renderAnswer().ok)
            assertEquals(RenderState(NO, UNKNOWN), card.renderAnswer().assessment.overall)
            assertEquals(card.renderAnswer().assessment.overall, uc.status.boardSnapshot()!!.assessment.cards[index])
            val board = status()["board"] as Map<*, *>
            val row = (board["cards"] as List<*>)[index] as Map<*, *>
            assertEquals(listOf(false, null, "EXCEPTION"), listOf("rendered", "fresh", "failure").map(row::get))
            assertFalse("ok" in row || "stale" in row)
        } finally {
            fx.renderer.writeThrows = null
            post("/card", body + ("force" to true))
        }
    }

    @Test fun `카드를 쓰는 동안 상태는 마지막 보드로 답하고 완료 뒤 캐시도 같은 그림을 판정한다`() {
        val index = 1
        val gate = CountDownLatch(1)
        val before = uc.status.boardSnapshot()!!.board.cards[index]
        fx.renderer.writeHold = before.previewId to gate
        val pending = runBlocking { uc.boards.drawCardSnapshot(index, true, "test", await = false) }
        try {
            assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS))
            assertEquals(RenderState(UNKNOWN, UNKNOWN), pending.renderAnswer().assessment.overall)
            assertFalse(pending.renderAnswer().ok)
            val board = status()["board"] as Map<*, *>
            val row = (board["cards"] as List<*>)[index] as Map<*, *>
            assertEquals(before.artifactRevision, (row["imageUrl"] as String).substringAfterLast("?t=").toLong())
        } finally {
            gate.countDown()
        }
        awaitUntil("카드 쓰기 완료") { uc.workspace.now.board!!.cards[index].writing == null }
        val first = runBlocking { uc.boards.drawCardSnapshot(index, true, "test") }
        val cached = runBlocking { uc.boards.drawCardSnapshot(index, false, "test") }
        assertEquals(first.renderAnswer(), cached.renderAnswer())
        assertEquals(RenderState(YES, YES), first.renderAnswer().assessment.overall)
        assertEquals(first.renderAnswer().assessment.overall, uc.status.boardSnapshot()!!.assessment.cards[index])
    }

    private fun status(): Map<*, *> = CompletableFuture.supplyAsync { request("GET", "/status", null).second as Map<*, *> }.get(3, TimeUnit.SECONDS)

    @Test fun `selection 은 POST 면 가리킨 곳을 적고 그 밖의 메서드면 읽는다`() {
        val posted = request("POST", "/selection", mapOf("file" to fx.file.path, "line" to 4, "node" to "Text"))
        assertEquals(200, posted.first)
        val read = request("GET", "/selection", null)
        assertEquals(200, read.first)
        assertEquals(4, ((read.second as Map<*, *>)["line"] as Number).toInt())
        assertEquals(200, request("PUT", "/selection", emptyMap()).first)
    }

    @Test fun `가리킨 출처를 selection 이 싣고, 모르는 출처면 싣지 않는다`() {
        fun read(origin: String?): Map<*, *> {
            request("POST", "/selection", mapOf("file" to fx.file.path, "line" to 4, "node" to "Unindexed", "origin" to origin))
            return request("GET", "/selection", null).second as Map<*, *>
        }
        for (kind in listOf("compose", "project", "library")) assertEquals(mapOf("kind" to kind), read(kind)["origin"])
        assertFalse("origin" in read(null))
        assertFalse("origin" in read("somewhere"))
    }

    @Test fun `조작한 화면에서 POST selection 은 최신으로 맞춘 그림을 싣는다`() {
        runBlocking { uc.boards.focus(0, by = "test") }
        fx.renderer.moving = true
        try {
            runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
            val before = fx.renderer.rerenders.get()
            val posted = request("POST", "/selection", mapOf("file" to fx.file.path, "line" to 4, "node" to "Text"))
            assertEquals(200, posted.first)
            assertEquals(before + 1, fx.renderer.rerenders.get())
        } finally {
            fx.renderer.moving = false
            request("POST", "/focus", mapOf("index" to 0, "off" to true))
        }
    }

    @Test fun `프로젝트 밖 파일은 읽지도 컴파일하지도 그리지도 않고 이유를 답한다`() {
        val outside = Files.createTempDirectory("prevue-outside").toFile().canonicalFile
        try {
            val file = File(outside, "Evil.kt").apply { writeText("package evil\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun Evil() {}\n") }
            val link = Files.createSymbolicLink(File(fx.srcRoot, "demo/Linked.kt").toPath(), file.toPath()).toFile()
            val values = File(outside, "res/values/strings.xml").apply { parentFile.mkdirs(); writeText("<resources/>") }
            val compiled = fx.compiler.compiled.size
            val shown = fx.renderer.shown.size
            val tabs = uc.workspace.now.tabs.map { it.key }
            for (path in listOf(file.path, link.path, "${fx.root.path}/../${outside.name}/Evil.kt")) {
                val answers = listOf(
                    request("POST", "/show", mapOf("target" to path)),
                    request("POST", "/reload", mapOf("files" to listOf(fx.file.path, path))),
                    request("POST", "/previews", mapOf("file" to path)),
                    request("GET", "/gallery/card?file=" + URLEncoder.encode(path, UTF_8), null),
                )
                for ((code, body) in answers) {
                    assertEquals(400, code, path)
                    val error = (body as Map<*, *>)["error"].toString()
                    assertTrue(file.path in error && "outside the project" in error && "Ask your agent" in error, error)
                }
            }
            assertEquals(400, request("POST", "/reload", mapOf("files" to listOf(values.path))).first)
            assertEquals(compiled, fx.compiler.compiled.size)
            assertEquals(shown, fx.renderer.shown.size)
            assertEquals(tabs, uc.workspace.now.tabs.map { it.key })
        } finally { File(fx.srcRoot, "demo/Linked.kt").delete(); outside.deleteRecursively() }
    }

    @Test fun `scroll 이 빗나가면 422, 후보가 여럿이면 409`() {
        fun n(line: Int, top: Int) = ViewNode("Row", "Cards.kt", line, 0, top, 100, top + 50)
        fx.renderer.liveTree = LiveTree(1080, 1920, listOf(n(3, 100), n(3, 300)))
        assertEquals(422, request("POST", "/scroll", mapOf("at" to "Cards.kt:9")).first)
        assertEquals(409, request("POST", "/scroll", mapOf("at" to "Cards.kt:3")).first)
        assertEquals(422, request("POST", "/scroll", mapOf("at" to "Cards.kt:x")).first)
        assertEquals(200, request("POST", "/scroll", emptyMap()).first)
    }

    private fun post(path: String, body: Map<String, Any?>) = request("POST", path, body)

    private fun request(method: String, path: String, body: Map<String, Any?>?): Pair<Int, Any?> {
        val connection = URI("http://127.0.0.1:$port$path").toURL().openConnection() as HttpURLConnection
        connection.requestMethod = method
        connection.setRequestProperty("Content-Type", "application/json")
        if (body != null) { connection.doOutput = true; connection.outputStream.use { it.write(Json.str(body).toByteArray(UTF_8)) } }
        val code = connection.responseCode
        val text = (if (code < 400) connection.inputStream else connection.errorStream)?.use { it.readBytes().toString(UTF_8) }.orEmpty()
        connection.disconnect()
        return code to (if (text.isBlank()) null else Json.parse(text))
    }
}
