package prevue.infrastructure.controller.http

import prevue.infrastructure.bindings.SystemClocks
import java.io.File
import java.net.HttpURLConnection
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.nio.file.Files
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.coroutines.EmptyCoroutineContext
import java.net.InetAddress
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.FlowCollector
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import prevue.server.fake.Fixture
import prevue.server.fake.awaitUntil
import prevue.server.fake.realDispatchers
import prevue.server.fake.LaneSpy
import prevue.common.PrevueDispatchers

class ServerTest {
    private val fx = Fixture()

    @AfterEach fun tearDown() = fx.close()

    @Test fun `server 확인은 활동이 아니고 다른 요청은 활동이다`() {
        val nowNs = AtomicLong(1_000_000_000)
        val (port, graph) = fx.served { fx.graph(hooks = it, monotonic = nowNs::get) }
        val ui = graph.entryPoints
        val gateway = ui.gateway
        try {
            fun get(path: String) = (URI("http://127.0.0.1:$port$path").toURL().openConnection() as HttpURLConnection).run { responseCode.also { disconnect() } }
            val t0 = gateway.lastActivityNs
            nowNs.addAndGet(5_000_000)
            assertEquals(200, get("/server"))
            assertEquals(t0, gateway.lastActivityNs)

            nowNs.addAndGet(5_000_000)
            assertEquals(200, get("/status"))
            assertEquals(nowNs.get(), gateway.lastActivityNs)
        } finally { runBlocking { ui.stop() } }
    }

    @Test fun `정적 파일은 확장자로 Content-Type 을 고르고 산출물이 뷰어보다 먼저다`() {
        val viewer = File(fx.root, "viewer-static").apply { mkdirs() }
        val out = File(fx.root, "out-static").apply { mkdirs() }
        for (name in listOf("index.html", "a.png", "a.json", "a.js", "a.css", "a.svg", "a.woff2", "a.bin")) File(viewer, name).writeText(name)
        File(out, "a.json").writeText("from out")
        val gateway = HttpGateway(SystemClocks.monotonic, HttpSeat(0, null, viewer, out, RequestAccess { ex, _ -> ex }), HttpEndpoint { null }, EmptyCoroutineContext, realDispatchers) {}
        gateway.start()
        val port = gateway.boundPort
        try {
            fun get(path: String) = (URI("http://127.0.0.1:$port$path").toURL().openConnection() as HttpURLConnection).run {
                Triple(responseCode, getHeaderField("Content-Type"), if (responseCode == 200) inputStream.use { String(it.readBytes()) } else null)
                    .also { disconnect() }
            }
            assertEquals(Triple(200, "text/html; charset=utf-8", "index.html"), get("/"))
            assertEquals("image/png", get("/a.png").second)
            assertEquals(Triple(200, "application/json", "from out"), get("/a.json"))
            assertEquals("text/javascript", get("/a.js").second)
            assertEquals("text/css", get("/a.css").second)
            assertEquals("image/svg+xml", get("/a.svg").second)
            assertEquals("font/woff2", get("/a.woff2").second)
            assertEquals("application/octet-stream", get("/a.bin").second)
            assertEquals(404, get("/nope.html").first)
        } finally { runBlocking { gateway.stop() } }
    }

    @Test fun `정적 파일은 하위 디렉터리를 내주고 뷰어 · 산출물 밖으로 나가지 못한다`() {
        val viewer = File(fx.root, "viewer-static").apply { mkdirs() }
        val out = File(fx.root, "out-static").apply { mkdirs() }
        File(viewer, "js").mkdirs(); File(viewer, "js/app.js").writeText("app")
        File(out, "mod").mkdirs(); File(out, "mod/p.png").writeText("png")
        File(fx.root, "secret.txt").writeText("SECRET")
        File(fx.root, "viewer-static-evil").mkdirs(); File(fx.root, "viewer-static-evil/x.txt").writeText("SECRET")
        Files.createSymbolicLink(File(out, "link").toPath(), fx.root.toPath())
        val gateway = HttpGateway(SystemClocks.monotonic, HttpSeat(0, null, viewer, out, RequestAccess { ex, _ -> ex }), HttpEndpoint { null }, EmptyCoroutineContext, realDispatchers) {}
        gateway.start()
        val port = gateway.boundPort
        try {
            fun raw(target: String) = Socket("127.0.0.1", port).use { socket ->
                socket.getOutputStream().write("GET $target HTTP/1.1\r\nHost: 127.0.0.1:$port\r\nConnection: close\r\n\r\n".toByteArray())
                String(socket.getInputStream().readBytes())
            }
            assertTrue(raw("/js/app.js").let { it.startsWith("HTTP/1.1 200") && it.endsWith("app") })
            assertTrue(raw("/mod/p.png").let { it.startsWith("HTTP/1.1 200") && it.endsWith("png") })
            for (path in listOf("/../secret.txt", "/../../../secret.txt", "/%2e%2e/secret.txt", "/%2e%2e/%2e%2e/%2e%2e/secret.txt",
                "/js/../../secret.txt", "/../viewer-static-evil/x.txt", "/..%2fsecret.txt", "/link/secret.txt")) {
                val response = raw(path)
                assertTrue(response.startsWith("HTTP/1.1 404"), "$path -> ${response.lineSequence().first()}")
                assertFalse(response.contains("SECRET"), path)
            }
        } finally { runBlocking { gateway.stop() } }
    }

    @Test fun `다른 주소 · 출처 · 사이트의 요청과 JSON이 아닌 POST는 입구에 닿기 전에 거절한다`() {
        val viewer = File(fx.root, "viewer-static").apply { mkdirs() }
        File(viewer, "index.html").writeText("index")
        val reached = CopyOnWriteArrayList<String>()
        val shutdowns = AtomicInteger()
        val nowNs = AtomicLong(1)
        val probe = HttpEndpoint { request ->
            if (request.path != "/probe") return@HttpEndpoint null
            reached += request.method
            HttpReply.Json(200, mapOf("ok" to true))
        }
        val gateway = HttpGateway(nowNs::get, HttpSeat(0, null, viewer, viewer, RequestAccess { ex, _ -> ex }), probe, EmptyCoroutineContext, realDispatchers) { shutdowns.incrementAndGet() }
        gateway.start()
        val port = gateway.boundPort
        val own = "127.0.0.1:$port"
        val json = "Content-Type: application/json"
        try {
            fun send(method: String, path: String, host: String?, vararg headers: String): Int = Socket("127.0.0.1", port).use { socket ->
                val lines = listOf("$method $path HTTP/1.1") + listOfNotNull(host?.let { "Host: $it" }) + headers + listOf("Connection: close", "Content-Length: 0")
                socket.getOutputStream().write((lines.joinToString("\r\n") + "\r\n\r\n").toByteArray())
                String(socket.getInputStream().readBytes()).substringAfter(' ').take(3).toInt()
            }
            nowNs.set(100)
            for (host in listOf("evil.example:$port", "127.0.0.1", "localhost", "127.0.0.1:${port - 1}", "127.0.0.1.evil.example:$port")) {
                for (path in listOf("/server", "/", "/probe")) assertEquals(403, send("GET", path, host), "$host $path")
                assertEquals(403, send("POST", "/shutdown", host, json), host)
            }
            assertEquals(400, send("POST", "/shutdown", null, json))
            for (origin in listOf("https://evil.example", "null", "http://127.0.0.1:${port - 1}", "https://$own", "http://localhost:$port")) {
                assertEquals(403, send("POST", "/shutdown", own, json, "Origin: $origin"), origin)
                assertEquals(403, send("OPTIONS", "/probe", own, "Origin: $origin"), origin)
            }
            for (site in listOf("cross-site", "same-site")) {
                for (dest in listOf("image", "empty", "iframe")) {
                    val mode = if (dest == "iframe") "navigate" else "no-cors"
                    for (path in listOf("/", "/probe")) assertEquals(403, send("GET", path, own, "Sec-Fetch-Site: $site", "Sec-Fetch-Mode: $mode", "Sec-Fetch-Dest: $dest"), "$site $dest $path")
                }
                assertEquals(403, send("GET", "/probe", own, "Sec-Fetch-Site: $site", "Sec-Fetch-Mode: navigate", "Sec-Fetch-Dest: document"))
            }
            for (type in listOf(emptyArray(), arrayOf("Content-Type: text/plain"), arrayOf("Content-Type: application/x-www-form-urlencoded"), arrayOf("Content-Type: application/jsonp"))) {
                for (path in listOf("/probe", "/shutdown")) assertEquals(415, send("POST", path, own, *type), "$path ${type.toList()}")
            }
            assertEquals(emptyList<String>(), reached)
            assertEquals(0, shutdowns.get())
            assertEquals(1, gateway.lastActivityNs)

            for (site in listOf("cross-site", "same-site", "same-origin", "none"))
                assertEquals(200, send("GET", "/", own, "Sec-Fetch-Site: $site", "Sec-Fetch-Mode: navigate", "Sec-Fetch-Dest: document"), site)
            for (host in listOf(own, "localhost:$port", "LOCALHOST:$port")) {
                assertEquals(200, send("GET", "/probe", host))
                assertEquals(200, send("POST", "/probe", host, "content-type: Application/JSON; charset=utf-8", "Origin: http://${host.lowercase()}", "Sec-Fetch-Site: same-origin"))
            }
            assertEquals(200, send("GET", "/probe", "127.0.0.1:0$port"))
            assertEquals(200, send("POST", "/shutdown", own, json))
            assertEquals(1, shutdowns.get())
        } finally { runBlocking { gateway.stop() } }
    }

    @Test fun `멈춘 뒤의 기다림은 진행 중인 요청의 입구 코드가 끝날 때까지다`() {
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val finished = CompletableDeferred<Unit>()
        val slow = HttpEndpoint { request ->
            if (request.path != "/slow") return@HttpEndpoint null
            entered.complete(Unit)
            release.await()
            finished.complete(Unit)
            HttpReply.Empty(200)
        }
        val gateway = HttpGateway(SystemClocks.monotonic, HttpSeat(0, null, fx.root, fx.root, RequestAccess { ex, _ -> ex }), slow, EmptyCoroutineContext, realDispatchers) {}
        gateway.start()
        val port = gateway.boundPort
        val client = getAsync(port, "/slow")
        try {
            runBlocking {
                withTimeout(5_000) { entered.await() }
                gateway.stopAccepting()
                val waiting = launch(Dispatchers.IO) { gateway.awaitStopped() }
                delay(200)
                assertFalse(waiting.isCompleted, "진행 중인 요청을 기다리지 않았다")
                release.complete(Unit)
                withTimeout(5_000) { waiting.join() }
                assertTrue(finished.isCompleted)
            }
        } finally {
            release.complete(Unit)
            runBlocking { withTimeout(5_000) { gateway.stop() } }
            runCatching { client.get(5, TimeUnit.SECONDS) }
        }
    }

    @Test fun `부모 스코프가 먼저 취소돼도 멈추면 포트를 놓는다`() {
        val parent = Job()
        val gateway = HttpGateway(SystemClocks.monotonic, HttpSeat(0, null, fx.root, fx.root, RequestAccess { ex, _ -> ex }), HttpEndpoint { null }, parent, realDispatchers) {}
        gateway.start()
        val port = gateway.boundPort
        parent.cancel()
        runBlocking { withTimeout(5_000) { gateway.stop() } }
        ServerSocket(port, 1, InetAddress.getByName("127.0.0.1")).close()
    }

    @Test fun `요청은 io 의 64줄 뷰에서만 돈다`() {
        val io = LaneSpy(realDispatchers.io)
        val default = LaneSpy(realDispatchers.default)
        val gateway = HttpGateway(SystemClocks.monotonic, HttpSeat(0, null, fx.root, fx.root, RequestAccess { ex, _ -> ex }), HttpEndpoint { null }, EmptyCoroutineContext, PrevueDispatchers(io, default)) {}
        gateway.start()
        val port = gateway.boundPort
        try {
            assertEquals(200, getAsync(port, "/server").get(5, TimeUnit.SECONDS))
            assertEquals(404, getAsync(port, "/nothing-here").get(5, TimeUnit.SECONDS))
        } finally { runBlocking { withTimeout(5_000) { gateway.stop() } } }
        assertEquals(listOf(64 to "prevue-http"), io.lanes())
        assertTrue(io.view("prevue-http").dispatched >= 2, "요청이 청한 뷰에서 돌지 않았다")
        assertEquals(emptyList<LaneSpy.View>(), default.views)
        assertEquals(0 to 0, io.dispatched to default.dispatched, "뷰를 거치지 않고 디스패처에 바로 올렸다")
    }

    @Test fun `입력 오류 예외는 400 으로 내부 예외는 500 으로 응답한다`() {
        val probe = HttpEndpoint { request ->
            when (request.path) {
                "/bad-arg" -> throw IllegalArgumentException("잘못된 인자")
                "/bad-phrase" -> throw prevue.domain.model.PhraseException(
                    prevue.domain.model.phrase("tabs.fqnNoSource", "target" to "demo.Missing"),
                )
                "/many" -> throw prevue.domain.model.TargetCandidates(
                    listOf("a.AKt.Card", "b.BKt.Card"),
                    prevue.domain.model.phrase("tabs.fqnMany", "target" to "Card", "candidates" to "a.AKt.Card, b.BKt.Card"),
                )
                "/bad-body" -> HttpReply.Json(200, request.body())
                "/bad-reply" -> HttpReply.Json(200, mapOf("value" to object { override fun toString(): String = error("못 옮기는 값") }))
                "/internal" -> error("내부 고장")
                else -> null
            }
        }
        val gateway = HttpGateway(SystemClocks.monotonic, HttpSeat(0, null, fx.root, fx.root, RequestAccess { ex, _ -> ex }), probe, EmptyCoroutineContext, realDispatchers) {}
        gateway.start()
        val port = gateway.boundPort
        try {
            fun postRaw(path: String, body: String): Pair<Int, String> =
                (URI("http://127.0.0.1:$port$path").toURL().openConnection() as HttpURLConnection).run {
                    requestMethod = "POST"
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    outputStream.use { it.write(body.toByteArray()) }
                    val stream = if (responseCode < 400) inputStream else errorStream
                    (responseCode to String(stream.readBytes())).also { disconnect() }
                }

            val (argCode, argBody) = postRaw("/bad-arg", "{}")
            assertEquals(400, argCode)
            assertTrue(argBody.contains("\"ok\":false") && argBody.contains("잘못된 인자"), argBody)

            val (phraseCode, phraseBody) = postRaw("/bad-phrase", "{}")
            assertEquals(400, phraseCode)
            assertTrue(phraseBody.contains("\"ok\":false") && phraseBody.contains("demo.Missing"), phraseBody)

            val (manyCode, manyBody) = postRaw("/many", "{}")
            assertEquals(400, manyCode)
            assertTrue(manyBody.contains("\"candidates\":[\"a.AKt.Card\",\"b.BKt.Card\"]"), manyBody)

            val (jsonCode, _) = postRaw("/bad-body", "{broken")
            assertEquals(400, jsonCode)

            val (arrayCode, arrayBody) = postRaw("/bad-body", "[1,2]")
            assertEquals(400, arrayCode)
            assertTrue(arrayBody.contains("JSON 객체가 아니다"), arrayBody)

            val (replyCode, replyBody) = postRaw("/bad-reply", "{}")
            assertEquals(500, replyCode)
            assertTrue(replyBody.contains("못 옮기는 값"), replyBody)

            val (internalCode, internalBody) = postRaw("/internal", "{}")
            assertEquals(500, internalCode)
            assertTrue(internalBody.contains("\"ok\":false") && internalBody.contains("내부 고장"), internalBody)
        } finally { runBlocking { withTimeout(5_000) { gateway.stop() } } }
    }

    @Test fun `스트림을 쓰다 실패하면 두 번째 응답 없이 연결만 닫는다`() = gateway({ request ->
        if (request.path == "/broken") streamOf { emit(listOf("첫 조각".toByteArray())); error("쓰다 고장") } else null
    }) { _, port ->
        val received = open(port, "/broken").use { String(it.getInputStream().readBytes()) }
        assertEquals(1, Regex("HTTP/1\\.1").findAll(received).count(), received)
        assertTrue(received.startsWith("HTTP/1.1 200") && "첫 조각" in received, received)
        assertFalse("쓰다 고장" in received, received)
    }

    @Test fun `브라우저가 끊으면 스트림의 구독도 끝난다`() {
        val ended = CompletableDeferred<Unit>()
        gateway({ request ->
            if (request.path != "/ticks") null
            else streamOf { try { while (true) { emit(listOf(ByteArray(1_024))); delay(5) } } finally { ended.complete(Unit) } }
        }) { _, port ->
            open(port, "/ticks").use { assertTrue(it.getInputStream().read() > 0) }
            runBlocking { withTimeout(5_000) { ended.await() } }
        }
    }

    @Test fun `멈추면 보낼 것이 없는 스트림도 취소하고 끝날 때까지 기다린다`() {
        val entered = CompletableDeferred<Unit>()
        val ended = CompletableDeferred<Unit>()
        gateway({ request ->
            if (request.path != "/quiet") null
            else streamOf { try { entered.complete(Unit); awaitCancellation() } finally { ended.complete(Unit) } }
        }) { gateway, port ->
            open(port, "/quiet").use {
                runBlocking {
                    withTimeout(5_000) { entered.await(); gateway.stop() }
                    assertTrue(ended.isCompleted)
                }
            }
        }
    }

    @Test fun `읽지 않는 스트림이 64개를 넘어도 요청에 답하고 멈춘다`() {
        val writing = AtomicInteger()
        val large = ByteArray(8 * 1_024 * 1_024)
        gateway({ request ->
            when (request.path) {
                "/stuck" -> streamOf { writing.incrementAndGet(); emit(listOf(large)); writing.decrementAndGet() }
                "/probe" -> HttpReply.Json(200, mapOf("ok" to true))
                else -> null
            }
        }) { gateway, port ->
            val stuck = List(70) { open(port, "/stuck") }
            try {
                awaitUntil("쓰기가 막힌 스트림 64개") { writing.get() >= 64 }
                assertEquals(200, getAsync(port, "/probe").get(5, TimeUnit.SECONDS))
                runBlocking { withTimeout(5_000) { gateway.stop() } }
            } finally { stuck.forEach(Socket::close) }
        }
    }

    private fun streamOf(writes: suspend FlowCollector<List<ByteArray>>.() -> Unit) = HttpReply.Stream("text/plain", flow(writes))

    private fun gateway(endpoint: HttpEndpoint, use: (HttpGateway, Int) -> Unit) {
        val gateway = HttpGateway(SystemClocks.monotonic, HttpSeat(0, null, fx.root, fx.root, RequestAccess { ex, _ -> ex }), endpoint, EmptyCoroutineContext, realDispatchers) {}
        gateway.start()
        try { use(gateway, gateway.boundPort) } finally { runBlocking { withTimeout(5_000) { gateway.stop() } } }
    }

    private fun open(port: Int, path: String) = Socket("127.0.0.1", port).apply {
        soTimeout = 5_000
        getOutputStream().write("GET $path HTTP/1.1\r\nHost: 127.0.0.1:$port\r\nConnection: close\r\n\r\n".toByteArray())
    }

    private fun getAsync(port: Int, path: String) = CompletableFuture.supplyAsync {
        (URI("http://127.0.0.1:$port$path").toURL().openConnection() as HttpURLConnection).run { responseCode.also { disconnect() } }
    }
}
