package prevue.infrastructure.controller.http

import java.io.DataInputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.Bitmap
import prevue.domain.model.Frame
import prevue.infrastructure.bindings.EntryHooks
import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.json.Json
import prevue.server.fake.FakeClock
import prevue.server.fake.Fixture
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.awaitUntil

class RequestAuthTest {
    private val fx = Fixture(previews = 2)
    private val agentKey = "12".repeat(32)
    private val viewerKey = "ab".repeat(32)
    private val stops = AtomicInteger()
    private val served = fx.served {
        val hooks = EntryHooks(it.port, RequestAuth(agentKey, viewerKey, SystemClocks.monotonic)) { stops.incrementAndGet() }
        fx.graph(clock = FakeClock(start = fx.file.lastModified()), hooks = hooks)
    }
    private val port = served.port
    private val gateway = served.graph.entryPoints.gateway

    @AfterEach fun close() = fx.close()

    private fun connection(path: String, post: Boolean = false): HttpURLConnection =
        (URI("http://127.0.0.1:$port$path").toURL().openConnection() as HttpURLConnection).apply {
            connectTimeout = 3000
            readTimeout = 3000
            if (post) {
                requestMethod = "POST"
                setRequestProperty("Content-Type", "application/json")
                doOutput = true
            }
        }

    private fun challenge(path: String, key: String): String {
        val nonce = "ef".repeat(32)
        val response = connection(path, path != "/server").apply { setRequestProperty("X-Prevue-Challenge", nonce) }
        val text = response.inputStream.bufferedReader().use { it.readText() }
        val id = text.substringBefore(':')
        assertTrue(Signer(key).matches(text.substringAfter(':'), "hello\n$port\n$nonce\n$id"))
        return id
    }

    private fun signed(path: String, key: String, id: String, body: String?, actual: String? = body): HttpURLConnection {
        val method = if (body == null) "GET" else "POST"
        val signature = Signer(key).sign("request\n$port\n$id\n$method\n$path\n", body.orEmpty().toByteArray())
        val response = connection(path, body != null)
        response.setRequestProperty("X-Prevue-Proof", "$id:$signature")
        if (actual != null) response.outputStream.use { it.write(actual.toByteArray()) }
        return response
    }

    private fun post(path: String, key: String, id: String, body: String, actual: String = body): Int =
        signed(path, key, id, body, actual).run { responseCode.also { disconnect() } }

    private fun json(path: String, key: String, body: String?, code: Int): Map<*, *> {
        val id = challenge(if (key == agentKey) "/server" else "/viewer/request", key)
        val response = signed(path, key, id, body)
        try {
            assertEquals(code, response.responseCode, path)
            val bytes = (if (code < 400) response.inputStream else response.errorStream).use { it.readBytes() }
            assertTrue(Signer(key).matches(response.getHeaderField("X-Prevue-Reply"), "response\n$id\n$code\n", bytes))
            return Json.parse(bytes.decodeToString()) as Map<*, *>
        } finally {
            response.disconnect()
        }
    }

    private fun agent(path: String, body: Map<String, Any?>? = null, code: Int = 200) =
        json(path, agentKey, body?.let { Json.str(it) }, code)

    private fun viewer(path: String, body: Map<String, Any?>? = null, code: Int = 200): Map<*, *> {
        val request = mapOf("path" to path, "method" to if (body == null) "GET" else "POST")
        return json("/viewer/request", viewerKey, Json.str(if (body == null) request else request + ("body" to body)), code)
    }

    @Test fun missingAndForgedRequestsNeverReachRoutes() {
        val initial = gateway.lastActivityNs
        for (path in listOf("/", "/status", "/identity", "/server", "/events", "/stream", "/viewer/state", "/index.html")) {
            assertEquals(401, connection(path).responseCode, path)
        }
        val id = challenge("/server", agentKey)
        assertEquals(401, post("/shutdown", viewerKey, id, "{}"))
        assertEquals(401, post("/shutdown", agentKey, challenge("/server", agentKey), "{}", "{ }"))
        assertEquals(0, stops.get())
        assertEquals(initial, gateway.lastActivityNs)
    }

    @Test fun oneUseEvenWhenTwoRequestsRace() {
        val id = challenge("/server", agentKey)
        val calls = (1..2).map { java.util.concurrent.CompletableFuture.supplyAsync { post("/shutdown", agentKey, id, "{}") } }
        val codes = calls.map { it.get() }
        assertEquals(listOf(200, 401), codes.sorted())
        assertEquals(1, stops.get())
    }

    @Test fun viewerCanReadRenderedPostureImages() {
        val path = "/viewer/request"
        val name = "AdaptivePearlPreview@original-0.png"
        fx.renderer.outDir.resolve(name).writeBytes(byteArrayOf(1))
        val body = """{"method":"GET","path":"/$name?t=123"}"""
        assertEquals(200, post(path, viewerKey, challenge(path, viewerKey), body))
    }

    @Test fun viewerCannotInvokeAgentOrReadArbitraryFiles() {
        val refused = mapOf("error" to "Viewer operation not allowed")
        for (path in listOf("/status", "/identity", "/index.html", "/../secret.png", "/%2e%2e/secret.json")) {
            assertEquals(refused, viewer(path, code = 403), path)
        }
        for (path in listOf("/shutdown", "/show", "/wait", "/touch", "/selection", "/focus", "/status")) {
            assertEquals(refused, viewer(path, emptyMap(), 403), path)
        }
        assertEquals(0, stops.get())
    }

    @Test fun onlyAgentInputErrorsCarryAnExitCode() {
        val missingTarget = agent("/show", emptyMap(), 400)
        val missingFile = viewer("/viewer/open", emptyMap(), 400)
        for (body in listOf(missingTarget, missingFile)) {
            assertEquals(false, body["ok"])
            assertTrue(body["error"] is String)
        }
        assertEquals("Failed", missingTarget["outcome"])
        assertEquals(1L, missingTarget["exitCode"])
        assertEquals(setOf("ok", "error"), missingFile.keys)
    }

    @Test fun missingAndNullCoordinatesKeepClientSpecificFailures() {
        for (body in listOf(mapOf("x" to 12), mapOf("x" to 12, "y" to null))) {
            val command = agent("/touch", body, 400)
            val intent = viewer("/viewer/touch", body, 400)
            assertEquals(1L, command["exitCode"])
            assertTrue("outcome" !in command)
            assertEquals(mapOf("ok" to false, "error" to command["error"]), intent)
        }
        assertTrue(fx.renderer.touches.isEmpty())
    }

    @Test fun `깨진 본문은 본문을 쓰는 경로만 거절한다`() {
        val broken = "{broken"
        val show = json("/show", agentKey, broken, 400)
        assertEquals("Failed", show["outcome"])
        assertEquals(1L, show["exitCode"])
        assertEquals(setOf("ok", "error"), json("/selection", agentKey, broken, 400).keys)
        assertTrue("board" in json("/status", agentKey, broken, 200).keys)
        assertEquals("no route POST /nowhere", json("/nowhere", agentKey, broken, 404)["error"])
        fun intent(name: String, body: Any) =
            Json.str(mapOf("method" to "POST", "path" to "/viewer/$name", "body" to body))
        for (name in listOf("open", "touch", "nowhere")) {
            assertEquals(setOf("ok", "error"), json("/viewer/request", viewerKey, intent(name, listOf(1)), 400).keys, name)
        }
        json("/viewer/request", viewerKey, intent("nowhere", emptyMap<String, Any>()), 404)
        assertEquals(0, stops.get())
        assertEquals(mapOf("ok" to true), json("/shutdown", agentKey, broken, 200))
        assertEquals(1, stops.get())
    }

    @Test fun `서명된 스트림은 조각 하나에 알림 하나나 그림 하나를 싣는다`() {
        agent("/show", mapOf("target" to fx.file.path))
        fx.renderer.frames.add(Frame(false, true, Bitmap(8, 8, IntArray(64)), 0, 0, 0))
        agent("/focus", mapOf("index" to 0))
        chunks("/events") { next -> assertTrue(next().decodeToString().startsWith("data: {\"type\":\"state\"")) }
        chunks("/stream") { next ->
            assertEquals("--prevueframe\r\nContent-Type: image/jpeg\r\n\r\n", next().decodeToString())
            assertTrue(next().first().toInt() and 0xff in setOf(0xff, 0x89))
            assertEquals("\r\n--prevueframe\r\nContent-Type: image/jpeg\r\n\r\n", next().decodeToString())
        }
    }

    private fun chunks(path: String, use: (() -> ByteArray) -> Unit) {
        val id = challenge("/viewer/request", viewerKey)
        val response = signed("/viewer/request", viewerKey, id, Json.str(mapOf("method" to "GET", "path" to path)))
        try {
            assertEquals(200, response.responseCode)
            assertTrue(Signer(viewerKey).matches(response.getHeaderField("X-Prevue-Reply"), "response\n$id\n200\n"))
            val input = DataInputStream(response.inputStream)
            var sequence = 0
            use {
                val size = input.readInt()
                val proof = input.readNBytes(64).decodeToString()
                input.readNBytes(size).also { assertTrue(Signer(viewerKey).matches(proof, "chunk\n$id\n${sequence++}\n", it)) }
            }
        } finally { response.disconnect() }
    }

    @Test fun agentOpensBoard() = checkBoard(fromViewer = false, partial = false)
    @Test fun viewerOpensBoard() = checkBoard(fromViewer = true, partial = false)
    @Test fun agentOpensPartiallyFailedBoard() = checkBoard(fromViewer = false, partial = true)
    @Test fun viewerOpensPartiallyFailedBoard() = checkBoard(fromViewer = true, partial = true)

    private fun openFromViewer() {
        val gate = CountDownLatch(1)
        fx.renderer.showGate = gate
        try {
            assertEquals(mapOf("ok" to true), viewer("/viewer/open", mapOf("file" to fx.file.path)))
            assertTrue(fx.renderer.showEntered.tryAcquire(3, TimeUnit.SECONDS))
            assertEquals(true, agent("/status")["busy"])
        } finally {
            gate.countDown()
        }
        runBlocking { served.graph.presenter.drain() }
    }

    private fun checkBoard(fromViewer: Boolean, partial: Boolean) {
        if (partial) fx.renderer.writeThrows = "Card1" to IOException("disk full")
        val code = if (partial) 422 else 200
        val expected = listOf(true, !partial)
        fun checkResult(result: Map<*, *>) {
            assertEquals(fx.file.path, result["file"])
            assertEquals("BoardDone", result["outcome"])
            assertEquals(!partial, result["ok"])
            assertEquals(listOf(!partial, if (partial) null else true), listOf(result["rendered"], result["fresh"]))
            assertEquals(if (partial) 1L else 0L, result["exitCode"])
            val cards = result["cards"] as List<*>
            assertEquals(expected, cards.map { (it as Map<*, *>)["rendered"] })
            if (partial) assertEquals("EXCEPTION", (cards[1] as Map<*, *>)["failure"])
        }
        if (fromViewer) openFromViewer()
        else checkResult(agent("/show", mapOf("target" to fx.file.path, "by" to "agent"), code))
        served.graph.workspace.awaitBoardFilled()
        checkResult(agent("/wait", mapOf("files" to listOf(fx.file.path), "timeout" to 2, "by" to "agent"), code))
        val board = agent("/status")["board"] as Map<*, *>
        val displayed = viewer("/viewer/state")["board"] as Map<*, *>
        assertEquals(fx.file.path, board["file"])
        assertEquals(board["file"], displayed["file"])
        val cards = board["cards"] as List<*>
        val visible = (displayed["groups"] as List<*>).flatMap { (it as Map<*, *>)["cards"] as List<*> }
        assertEquals(expected, cards.map { (it as Map<*, *>)["rendered"] })
        assertEquals(expected, visible.map { (it as Map<*, *>)["ok"] })
        visible.forEachIndexed { index, row ->
            val card = row as Map<*, *>
            assertEquals("Card$index", card["previewId"])
            assertEquals(true, card["rendered"])
            assertEquals((cards[index] as Map<*, *>)["imageUrl"], card["imageUrl"])
            assertEquals(expected[index], card["imageUrl"] is String)
            assertEquals(!expected[index], card["failure"] != null)
        }
    }

    @Test fun `에이전트로 열고 조작한 뒤 두 입구에서 같은 보드와 선택을 읽는다`() = checkWorkspace(false)

    @Test fun `뷰어로 열고 조작한 뒤 두 입구에서 같은 보드와 선택을 읽는다`() = checkWorkspace(true)

    private fun checkWorkspace(fromViewer: Boolean) {
        val focus = mapOf("index" to 1)
        val touch = mapOf("x" to 12, "y" to 34)
        val point = mapOf("line" to 6, "node" to "Text", "previewId" to "Card1", "chain" to listOf("Text", "Card1"))
        if (fromViewer) {
            openFromViewer()
            served.graph.workspace.awaitBoardFilled()
            awaitUntil("파일 색인") { served.graph.catalog.sourceIndex() != null }
            viewer("/viewer/focus", focus)
            viewer("/viewer/touch", touch)
            runBlocking { served.graph.presenter.drain() }
            viewer("/viewer/point", point + ("fileName" to fx.file.name))
        } else {
            agent("/show", mapOf("target" to fx.file.path))
            agent("/focus", focus)
            agent("/touch", touch)
            agent("/selection", point + ("file" to fx.file.path))
        }
        assertEquals(listOf(Triple("tap", 12, 34)), fx.renderer.touches)
        val state = viewer("/viewer/state")
        val board = agent("/board")
        val visible = state["board"] as Map<*, *>
        assertEquals(fx.file.path, board["file"])
        assertEquals(1L, board["focus"])
        for (key in listOf("file", "focus")) assertEquals(board[key], visible[key])
        val focused = state["focus"] as Map<*, *>
        assertEquals("Card1", focused["previewId"])
        assertEquals(true, focused["interactive"])
        val selection = agent("/selection")
        assertEquals("@${fx.file.path}#L6", selection["ref"])
        assertEquals(point["chain"], selection["chain"])
        assertEquals(if (fromViewer) "viewer" else "agent", selection["by"])
        val displayed = state["selection"] as Map<*, *>
        for (key in displayed.keys) assertEquals(selection[key], displayed[key], key.toString())
    }

    @Test fun sameTouchReachesRendererWithDifferentReplies() {
        agent("/show", mapOf("target" to fx.file.path))
        val point = mapOf("x" to 12, "y" to 34)
        val settled = agent("/touch", point + ("action" to "long"))
        assertEquals(true, settled["settled"])
        assertEquals(listOf(12L, 34L), settled["point"])
        assertTrue(settled["image"] is String)
        assertEquals(listOf(Triple("long", 12, 34)), fx.renderer.touches)
        val sent = agent("/touch", point + mapOf("action" to "long", "noSettle" to true))
        assertEquals(false, sent["settled"])
        assertEquals(listOf(0L, true), listOf(sent["exitCode"], sent["inputSent"]))
        assertTrue("image" !in sent)
        assertEquals(List(2) { Triple("long", 12, 34) }, fx.renderer.touches)
        val release = CompletableDeferred<Unit>()
        fx.renderer.onTouch = { _, _, _ -> release.await() }
        try {
            assertEquals(mapOf("ok" to true), viewer("/viewer/touch", point + ("type" to "long")))
        } finally {
            release.complete(Unit)
        }
        runBlocking { served.graph.presenter.drain() }
        assertEquals(List(3) { Triple("long", 12, 34) }, fx.renderer.touches)
    }
}
