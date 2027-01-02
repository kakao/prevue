package prevue.inbound.http.controller.browser

import app.cash.turbine.ReceiveTurbine
import app.cash.turbine.TurbineContext
import app.cash.turbine.turbineScope
import prevue.server.fake.testFile
import prevue.application.port.PreviewRepository
import prevue.outbound.source.SourcePreviewRepository
import prevue.server.fake.observedSource
import prevue.outbound.bindings.SystemClocks
import prevue.domain.model.FailureKind
import prevue.domain.model.Verbatim
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URLEncoder
import java.io.File
import java.nio.charset.StandardCharsets.UTF_8
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.Timeout
import org.junit.jupiter.api.assertThrows
import prevue.inbound.http.controller.http.HttpReply
import prevue.inbound.http.controller.http.HttpRequest
import prevue.json.Json
import prevue.server.fake.Fixture
import prevue.inbound.http.bindings.EntryHooks

@Timeout(20)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class BrowserEndpointTest {
    private val fx = Fixture(previews = 1)
    private val served = fx.served()
    private val port = served.port
    private val servedGraph = served.graph
    private val server = servedGraph.entryPoints

    @AfterAll fun down() = fx.close()

    @Test fun `POST viewer state 는 상태 읽기가 아니라 모르는 의도다`() {
        assertEquals(200, request("GET", "/viewer/state", null).first)
        assertEquals(404 to "no intent state", error("POST", "/viewer/state", emptyMap()))
        assertEquals(404 to "no intent nope", error("POST", "/viewer/nope", emptyMap()))
    }

    @Test fun `파일 목록과 앱 정보는 메서드를 가리지 않는다`() {
        for (method in listOf("GET", "POST")) {
            assertEquals(200, request(method, "/project-files.json", if (method == "POST") emptyMap() else null).first, method)
            assertEquals(200, request(method, "/preview-files.json", if (method == "POST") emptyMap() else null).first, method)
            assertEquals(200 to mapOf("name" to null, "icon" to false, "prevue" to null, "reveal" to false),
                request(method, "/app.json", if (method == "POST") emptyMap() else null), method)
        }
    }

    @Test fun `첫 색인 실패는 목록을 다시 받아도 진행 중이나 정상 빈 목록과 구별된다`() {
        Fixture(previews = 1).use { own ->
            val broken = object : PreviewRepository by SourcePreviewRepository(own.spec.classPath) {
                override fun outline(text: String, functions: Collection<String>) = error("index failed")
            }
            val (port, graph) = own.served { own.graph(hooks = it, previews = broken) }
            assertThrows<IllegalStateException> { runBlocking { graph.watchers.indexPreviewFiles() } }
            val failed = Json.parse(File("src/test/contract/preview-files.failed.json").readText()) as Map<*, *>
            repeat(2) { assertEquals(200 to failed["example"], request("GET", "/preview-files.json", null, port)) }
        }
    }

    private fun card(path: String, at: Int = port) = request("GET", "/gallery/card?file=" + URLEncoder.encode(path, UTF_8), null, at)

    private fun front(body: Any?) = ((body as Map<*, *>)["front"] as List<*>).map { it as Map<*, *> }

    @Test fun `갤러리 카드는 앞 세 장을 옆에서 그리고 장마다 이름과 센 장 수를 준다`() {
        Fixture(previews = 4).use { own ->
            val (port, graph) = own.served()
            val before = own.renderer.asides.size
            val (code, body) = card(own.file.path, port)
            assertEquals(200, code)
            assertEquals(4L, (body as Map<*, *>)["sheets"])
            val front = front(body)
            assertEquals(listOf(0L to "Card0", 1L to "Card1", 2L to "Card2"), front.map { it["i"] to it["name"] })
            assertTrue(front.all { it["variant"] == null }, front.toString())
            assertEquals(null, body["failure"])
            val image = front[1]["image"] as Map<*, *>
            assertTrue((image["url"] as String).startsWith("/gallery/shot/"), image.toString())
            assertEquals(100L to 100L, image["w"] to image["h"])
            assertEquals(listOf("Card0@gallery", "Card1@gallery", "Card2@gallery"), own.renderer.asides.drop(before).map { it.previewId })
            assertTrue(own.compiler.compiled.isEmpty(), "갤러리 카드가 컴파일했다")
            graph.entryPoints.stopInputs()
        }
    }

    @Test fun `갤러리가 그린 앞 장은 파일 목록에 같은 모양으로 실리고 그림 주소로 받는다`() {
        Fixture(previews = 2).use { own ->
            val (port, graph) = own.served()
            runBlocking { graph.watchers.indexPreviewFiles() }
            val drawn = front(card(own.file.path, port).second)
            val files = ((request("GET", "/preview-files.json", null, port).second as Map<*, *>)["files"] as List<*>).map { it as Map<*, *> }
            val shots = files.single { it["path"] == own.file.path }["shots"] as Map<*, *>
            assertEquals(2L, shots["sheets"])
            assertEquals(drawn, front(shots))
            assertEquals(200, open((drawn[0]["image"] as Map<*, *>)["url"] as String, port).responseCode)
            assertEquals(404, open("/gallery/shot/nope-0.png", port).responseCode)
            assertTrue(files.filter { it["path"] != own.file.path }.all { it["shots"] == null })
            graph.entryPoints.stopInputs()
        }
    }

    @Test fun `캐시에 남은 장은 갤러리가 다시 그리지 않는다`() {
        Fixture(previews = 3).use { own ->
            val (port, graph) = own.served()
            card(own.file.path, port)
            graph.galleryShots.image(graph.galleryShots.kept(own.file.observedSource().id)!!.shots[1].id)!!.testFile().delete()
            val before = own.renderer.asides.size
            assertEquals(3, front(card(own.file.path, port).second).count { it["image"] != null })
            assertEquals(listOf("Card1@gallery"), own.renderer.asides.drop(before).map { it.previewId })
            graph.entryPoints.stopInputs()
        }
    }

    @Test fun `갤러리 카드는 제공자 값 이름을 변주로 준다`() {
        File(fx.srcRoot, "demo/Names.kt").writeText("package demo\nclass Names : PreviewParameterProvider<String> { override val values = sequenceOf(\"a\", \"b\") }\n")
        val source = fx.file.readText()
        fx.file.writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun Card0(@PreviewParameter(Names::class) n: String) {}\n")
        fx.renderer.providerLabels["demo.Names"] = listOf("a", "b")
        try {
            val (code, body) = card(fx.file.path)
            assertEquals(200, code)
            assertEquals(listOf("Card0" to "a", "Card0" to "b"), front(body).map { it["name"] to it["variant"] })
        } finally { fx.file.writeText(source) }
    }

    @Test fun `못 그린 장은 건너뛰고 여섯 장 안에서 그려진 세 장을 모은다`() {
        Fixture(previews = 8).use { own ->
            val (port, graph) = own.served { own.graph(clock = SystemClocks.wall, hooks = it) }
            own.renderer.asideFails = "가짜 실패"
            own.renderer.asideFailsIf = { it.functionName in setOf("Card0", "Card2") }
            val before = own.renderer.asides.size
            val (_, body) = card(own.file.path, port)
            assertEquals(listOf("Card1", "Card3", "Card4"), front(body).map { it["name"] })
            assertEquals("가짜 실패", (body as Map<*, *>)["failure"])
            assertEquals((0..4).map { "Card$it@gallery" }, own.renderer.asides.drop(before).map { it.previewId })

            val again = own.renderer.asides.size
            assertEquals(listOf("Card1", "Card3", "Card4"), front(card(own.file.path, port).second).map { it["name"] })
            assertEquals(again, own.renderer.asides.size, "파일이 그대로면 못 그린 장도 다시 그리지 않는다")

            own.renderer.asideFailsIf = { true }
            own.file.setLastModified(System.currentTimeMillis() + 60_000)
            val after = own.renderer.asides.size
            front(card(own.file.path, port).second)
            assertEquals(listOf("Card0@gallery", "Card2@gallery"), own.renderer.asides.drop(after).map { it.previewId }, "파일이 바뀌면 못 그린 장만 다시")
            graph.entryPoints.stopInputs()
        }
    }

    @Test fun `빌드 전 누락은 다시 물어도 이유가 있고 소스를 건드리지 않아도 다시 그린다`() {
        Fixture(previews = 3).use { own ->
            val (port, graph) = own.served { own.graph(clock = SystemClocks.wall, hooks = it) }
            own.renderer.asideFailureKind = FailureKind.NOT_FOUND
            own.renderer.asideFails = "클래스 없음"
            repeat(2) {
                val body = card(own.file.path, port).second as Map<*, *>
                assertTrue(front(body).isEmpty())
                assertEquals("클래스 없음", body["failure"])
            }
            own.renderer.asideFails = null
            assertEquals(3, front(card(own.file.path, port).second).size)
            graph.entryPoints.stopInputs()
        }
    }

    @Test fun `산출물 저장이 실패해도 재시작 뒤 빌드 전에 누락된 장만 다시 그린다`() {
        Fixture(previews = 3).use { own ->
            val (port, graph) = own.served { own.graph(clock = SystemClocks.wall, hooks = it) }
            own.renderer.asideFailureKind = FailureKind.NOT_FOUND
            own.renderer.asideFails = "클래스 없음"
            own.renderer.asideFailsIf = { it.functionName == "Card1" }
            own.renderer.writeThrows = "Card1@gallery" to IOException("viewinfo 쓰기 실패")
            val body = card(own.file.path, port).second as Map<*, *>
            assertNull(own.renderer.writeThrows)
            assertEquals(listOf("Card0", "Card2"), front(body).map { it["name"] })
            assertEquals("클래스 없음", body["failure"])
            graph.entryPoints.stopInputs()

            own.renderer.asideFails = null
            val (next, restarted) = own.served { own.graph(clock = SystemClocks.wall, hooks = it) }
            runBlocking { restarted.watchers.indexPreviewFiles() }
            val files = (request("GET", "/preview-files.json", null, next).second as Map<*, *>)["files"] as List<*>
            assertNull(files.map { it as Map<*, *> }.single { it["path"] == own.file.path }["shots"])
            val before = own.renderer.asides.size
            assertEquals(listOf("Card0", "Card1", "Card2"), front(card(own.file.path, next).second).map { it["name"] })
            assertEquals(listOf("Card1@gallery"), own.renderer.asides.drop(before).map { it.previewId })
            restarted.entryPoints.stopInputs()
        }
    }

    @Test fun `그리다 서버가 죽은 장은 실패로 남아 다음에는 건너뛴다`() {
        Fixture(previews = 4).use { own ->
            val (port, graph) = own.served { own.graph(clock = SystemClocks.wall, hooks = it) }
            own.renderer.asideThrows = { it.functionName == "Card2" }
            assertTrue(card(own.file.path, port).first >= 500, "그리던 장에서 렌더러가 죽는다")
            graph.entryPoints.stopInputs()
            val (next, restarted) = own.served { own.graph(clock = SystemClocks.wall, hooks = it) }
            own.renderer.asideThrows = null
            val before = own.renderer.asides.size
            assertEquals(listOf("Card0", "Card1", "Card3"), front(card(own.file.path, next).second).map { it["name"] })
            assertEquals(listOf("Card3@gallery"), own.renderer.asides.drop(before).map { it.previewId })
            restarted.entryPoints.stopInputs()
        }
    }

    @Test fun `여섯 장이 모두 실패하면 그 뒤는 시도하지 않고 실패 카드다`() {
        Fixture(previews = 8).use { own ->
            val (port, graph) = own.served()
            own.renderer.asideFails = "가짜 실패"
            val before = own.renderer.asides.size
            val (_, body) = card(own.file.path, port)
            assertTrue(front(body).isEmpty())
            assertEquals(8L to "가짜 실패", (body as Map<*, *>)["sheets"] to body["failure"])
            assertEquals(6, own.renderer.asides.size - before)
            graph.entryPoints.stopInputs()
        }
    }

    @Test fun `갤러리 카드는 프리뷰 소스가 아니면 404 다`() {
        assertEquals(404 to mapOf("ok" to false), card(File(fx.root, "Nope.kt").path))
        assertEquals(404 to mapOf("ok" to false), request("GET", "/gallery/card", null))
        assertEquals(404, open("/gallery/sheet?file=" + URLEncoder.encode(fx.file.path, UTF_8)).responseCode)
    }

    @Test fun `stream 은 multipart 로 답하고 닫지 않는다`() {
        val connection = open("/stream")
        assertEquals(200, connection.responseCode)
        assertEquals("multipart/x-mixed-replace; boundary=prevueframe", connection.contentType)
        assertEquals("no-store", connection.getHeaderField("Cache-Control"))
        connection.disconnect()
    }

    @Test fun `SSE 는 연결하자마자 지금 상태를 받고 입구를 닫으면 끝난다`() {
        Fixture(previews = 1).use { own ->
            val (port, graph) = own.served()
            val connection = URI("http://127.0.0.1:$port/events").toURL().openConnection() as HttpURLConnection
            assertEquals("text/event-stream", connection.contentType)
            val reader = connection.inputStream.bufferedReader(UTF_8)
            val first = generateSequence { reader.readLine() }.first { it.startsWith("data: ") }
            assertEquals("state", (Json.parse(first.removePrefix("data: ")) as Map<*, *>)["type"])
            graph.entryPoints.stopInputs()
            try { reader.readLines() } catch (_: IOException) { }
        }
    }

    @Test fun `뷰어가 새로 붙어도 인터랙티브는 그대로다`() {
        Fixture(previews = 2).use { own ->
            val (port, uc) = own.served()
            runBlocking { uc.tabs.openPreview(own.file.path, null, emptyMap(), "test"); uc.boards.focus(1, by = "agent") }
            val connection = URI("http://127.0.0.1:$port/events").toURL().openConnection() as HttpURLConnection
            val reader = connection.inputStream.bufferedReader(UTF_8)
            val first = generateSequence { reader.readLine() }.first { it.startsWith("data: ") }
            assertEquals("state", (Json.parse(first.removePrefix("data: ")) as Map<*, *>)["type"])
            assertTrue(uc.status.read().interactive)
            uc.entryPoints.stopInputs()
            try { reader.readLines() } catch (_: IOException) { }
        }
    }

    @Test fun `서버 없이 요청 값만으로 결과를 돌려준다`() = runBlocking {
        val endpoint = servedGraph.router
        suspend fun reply(method: String, path: String, query: String? = null, body: Map<String, Any?> = emptyMap()) =
            endpoint.route(HttpRequest(method, path, query, viewer = true) { Json.str(body).toByteArray(UTF_8) })
        suspend fun json(method: String, path: String, query: String? = null, body: Map<String, Any?> = emptyMap()) =
            (reply(method, path, query, body) as HttpReply.Json).let { it.code to it.value }

        assertEquals(200 to mapOf("ok" to true), json("POST", "/viewer/cancel"))
        assertEquals(404 to mapOf("ok" to false, "error" to "no intent nowhere"), json("POST", "/viewer/nowhere"))
        assertEquals(404 to mapOf("ok" to false), json("GET", "/gallery/card", "file=" + URLEncoder.encode(File(fx.root, "Nope.kt").path, UTF_8)))
        assertEquals(404, (reply("GET", "/app-icon.png") as HttpReply.Empty).code)
        assertNull(reply("POST", "/app-icon.png"))
        assertNull(reply("GET", "/show"))
        assertEquals("fileName이 필요하다", assertThrows<IllegalArgumentException> { reply("POST", "/viewer/point") }.message)

        val events = reply("GET", "/events") as HttpReply.Stream
        assertEquals("text/event-stream", events.type)
        val line = events.writes.first().single().toString(UTF_8)
        assertEquals("state", (Json.parse(line.removePrefix("data: ")) as Map<*, *>)["type"])
        val frames = reply("GET", "/stream", "t=1&v=a") as HttpReply.Stream
        assertEquals("--prevueframe\r\nContent-Type: image/jpeg\r\n\r\n", frames.writes.first().single().toString(UTF_8))
    }

    @Test fun `그만 읽은 뷰어는 구독에서 빠진다`() {
        val feed = ViewerFeed(servedGraph.presenter)
        runBlocking { feed.subscribe().first() }
        assertEquals(0, feed.viewerCount)
    }

    @Test fun `멈춘 뷰어 연결이 다른 뷰어의 알림을 막지 않는다`() = withFeed { scope, feed ->
        feed.subscribe().onEach { awaitCancellation() }.testIn(scope)
        val live = feed.subscribe().testIn(scope)
        assertEquals("state", live.message()["type"])
        assertEquals(2, feed.viewerCount)
        repeat(100) {
            feed.pushUi(UiEvent.Flash(Verbatim("알림 $it")))
            assertTrue("알림 $it" in live.message().toString(), "살아 있는 뷰어가 ${it}번째 알림을 받지 못했다")
        }
    }

    @Test fun `다시 시작 알림은 바로 닫아도 뷰어에 닿고 상태는 서버 실행 id 를 싣는다`() = withFeed { scope, feed ->
        val live = feed.subscribe().testIn(scope)
        assertTrue(((live.message()["state"] as Map<*, *>)["boot"] as String).isNotEmpty())
        assertEquals(1, feed.viewerCount)
        feed.announceRestart()
        feed.close()
        assertEquals(mapOf("kind" to "restart"), live.message()["event"], "닫기 전에 보낸 다시 시작 알림이 뷰어에 닿지 않았다")
        live.awaitComplete()
    }

    @Test fun `viewer state 와 SSE 상태는 같은 서버 실행 id 를 싣는다`() {
        val sse = open("/events")
        val line = sse.inputStream.bufferedReader(UTF_8).use { it.readLine() }
        val pushed = (Json.parse(line.removePrefix("data: ")) as Map<*, *>)["state"] as Map<*, *>
        val read = request("GET", "/viewer/state", null).second as Map<*, *>
        assertTrue((read["boot"] as String).isNotEmpty())
        assertEquals(pushed["boot"], read["boot"])
    }

    @Test fun `구독과 pushState 가 겹쳐도 연결이 마지막에 받는 상태는 최신이다`() {
        val pool = Executors.newFixedThreadPool(2)
        try {
            repeat(100) {
                withFeed { scope, feed ->
                    val next = servedGraph.presenter.current()
                    val gate = CyclicBarrier(2)
                    val joining = pool.submit<ReceiveTurbine<List<ByteArray>>> { gate.await(); feed.subscribe().testIn(scope) }
                    val pushing = pool.submit { gate.await(); feed.pushState(next) }
                    pushing.get()
                    val live = joining.get()
                    var lastVersion = -1L
                    while (lastVersion != next.version) lastVersion = ((live.message()["state"] as Map<*, *>)["version"] as Number).toLong()
                }
            }
        } finally { pool.shutdownNow() }
    }

    private fun withFeed(use: suspend TurbineContext.(CoroutineScope, ViewerFeed) -> Unit) {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val feed = ViewerFeed(servedGraph.presenter)
        try { runBlocking { turbineScope { use(scope, feed) } } } finally { scope.cancel(); feed.close() }
    }

    private suspend fun ReceiveTurbine<List<ByteArray>>.message(): Map<*, *> =
        Json.parse(awaitItem().single().toString(UTF_8).removePrefix("data: ").trim()) as Map<*, *>

    private fun open(path: String, at: Int = port) = URI("http://127.0.0.1:$at$path").toURL().openConnection() as HttpURLConnection

    private fun error(method: String, path: String, body: Map<String, Any?>?): Pair<Int, String> =
        request(method, path, body).let { (code, json) -> code to (json as Map<*, *>)["error"].toString() }

    private fun request(method: String, path: String, body: Map<String, Any?>?, at: Int = port): Pair<Int, Any?> {
        val connection = open(path, at)
        connection.requestMethod = method
        connection.setRequestProperty("Content-Type", "application/json")
        if (body != null) { connection.doOutput = true; connection.outputStream.use { it.write(Json.str(body).toByteArray(UTF_8)) } }
        val code = connection.responseCode
        val text = (if (code < 400) connection.inputStream else connection.errorStream)?.use { it.readBytes().toString(UTF_8) }.orEmpty()
        connection.disconnect()
        return code to (if (text.isBlank()) null else Json.parse(text))
    }
}
