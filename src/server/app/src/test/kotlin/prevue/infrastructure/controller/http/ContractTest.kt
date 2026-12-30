package prevue.infrastructure.controller.http

import prevue.domain.model.BuildOutput
import prevue.server.fake.observedSource
import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import java.nio.charset.StandardCharsets.UTF_8
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import prevue.infrastructure.json.Json
import prevue.domain.model.Bitmap
import prevue.common.Clock
import prevue.domain.model.Frame
import prevue.server.fake.Fixture
import prevue.server.fake.awaitState
import prevue.server.fake.awaitUntil
import prevue.server.fake.eventually
import prevue.server.fake.awaitBoardFilled

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ContractTest {
    private val fx = Fixture(previews = 2).apply {
        File(libRoot, "lib/Badge.kt").apply { parentFile.mkdirs(); writeText("package lib\n@Composable fun Badge() {}\n") }
        File(srcRoot, "demo/Badges.kt").writeText("package demo\nimport lib.Badge\n@Preview @Composable fun BadgePreview() { Badge(); Text(\"x\") }\n")
    }
    private val served = fx.served { fx.graph(Clock(System::currentTimeMillis), hooks = it) }
    private val port = served.port
    private val uc = served.graph
    private val ws = uc.workspace
    private val server = uc.entryPoints
    private val viewer = uc.presenter
    private val events = CopyOnWriteArrayList<Map<String, Any?>>()
    private val update = System.getProperty("prevue.contract.update") == "true"
    private val dir = File("src/test/contract")

    @BeforeAll fun up() {
        Thread({
            val connection = URI("http://127.0.0.1:$port/events").toURL().openConnection() as HttpURLConnection
            connection.inputStream.bufferedReader(UTF_8).forEachLine { line ->
                @Suppress("UNCHECKED_CAST")
                if (line.startsWith("data: ")) events += Json.parse(line.removePrefix("data: ")) as Map<String, Any?>
            }
        }, "contract-sse").apply { isDaemon = true }.start()
        awaitUntil("SSE 의 state") { events.any { it["type"] == "state" } }
    }

    @AfterAll fun down() { runBlocking { server.stop() }; fx.close() }

    private fun settledStatus(): Pair<Int, Any?> {
        lateinit var settled: Pair<Int, Any?>
        prevue.server.fake.awaitUntil("바쁘지 않은 status") { get("/status").also { settled = it }.let { "busy" !in it.second as Map<*, *> } }
        return settled
    }

    @Test fun `HTTP 계약`() {
        val path = fx.file.path
        val misses = ArrayList<String>()
        fun check(name: String, response: Pair<Int, Any?>) { misses += compare(name, response.first, response.second) }

        check("board.none", get("/board"))
        check("show.file", post("/show", mapOf("target" to path, "by" to "agent")))
        check("identity", get("/identity"))
        ws.awaitBoardFilled()
        check("status", settledStatus())
        check("board", get("/board"))
        check("previews", post("/previews", mapOf("file" to path)))
        check("project-files", awaitIndex())
        check("preview-files.pending", get("/preview-files.json"))
        check("previews.of.pending", post("/previews", mapOf("of" to "Badge")))
        runBlocking { uc.watchers.indexPreviewFiles() }
        prevue.server.fake.awaitUntil("보드가 그린 앞 장이 갤러리 캐시에 남기") { uc.galleryShots.kept(File(path).observedSource().id) != null }
        check("preview-files", get("/preview-files.json"))
        check("previews.of", post("/previews", mapOf("of" to "lib.Badge")))
        val card = "/gallery/card?file=" + java.net.URLEncoder.encode(path, UTF_8)
        check("gallery.card", get(card))
        fx.renderer.asideFails = "그리지 못했다"
        check("gallery.card.failed", get("/gallery/card?file=" + java.net.URLEncoder.encode(File(fx.srcRoot, "demo/Badges.kt").path, UTF_8)))
        fx.renderer.asideFails = null
        check("gallery.card.none", get("/gallery/card?file=" + java.net.URLEncoder.encode(File(fx.root, "Nope.kt").path, UTF_8)))
        check("previews.of.none", post("/previews", mapOf("of" to "Nope")))
        check("card.cached", post("/card", mapOf("index" to 1)))
        check("card.force", post("/card", mapOf("index" to 1, "force" to true)))
        check("render", post("/render", emptyMap()))
        check("render.fresh", post("/render", mapOf("fresh" to true)))
        check("render.at", post("/render", mapOf("at" to 100)))
        check("touch", post("/touch", mapOf("x" to 10, "y" to 10)))
        check("touch.no-settle", post("/touch", mapOf("x" to 10, "y" to 10, "noSettle" to true)))
        fun n(line: Int, top: Int) = prevue.domain.model.ViewNode("Row", "Cards.kt", line, 0, top, 100, top + 50)
        fx.renderer.liveTree = prevue.domain.model.LiveTree(1080, 1920, listOf(n(3, 100), n(3, 300), n(4, 500), n(5, 3000)))
        check("touch.at", post("/touch", mapOf("at" to "Cards.kt:4")))
        check("touch.at.choose", post("/touch", mapOf("at" to "Cards.kt:3")))
        check("touch.at.offscreen", post("/touch", mapOf("at" to "Cards.kt:5")))
        check("scroll", post("/scroll", mapOf("at" to "Cards.kt:4")))
        check("scroll.until", post("/scroll", mapOf("until" to "Cards.kt:4")))
        check("scroll.until.none", post("/scroll", mapOf("until" to "없는 칸", "amount" to 1)))
        check("type", post("/type", mapOf("text" to "안녕")))
        fx.renderer.typeError = "포커스된 텍스트 필드가 없다"
        check("type.no-field", post("/type", mapOf("text" to "x")))
        fx.renderer.typeError = null
        runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
        ws.state.awaitState("정착의 기록", 2_000) { it.lastResult is prevue.domain.model.Settled }
        check("status.settled", settledStatus())
        check("board.settled", get("/board"))
        check("selection.none", get("/selection"))
        check("selection.post", post("/selection", mapOf("file" to path, "line" to 3, "previewId" to "Card0", "node" to "Text", "chain" to listOf("Box", "Text"), "bounds" to listOf(0, 0, 10, 10), "origin" to "compose")))
        check("selection", get("/selection"))

        check("viewer.state.board", get("/viewer/state"))
        check("viewer.point", post("/viewer/point", mapOf("fileName" to "Cards.kt", "line" to 3, "node" to "Text", "chain" to listOf("Box", "Layout", "Text"), "userChain" to listOf("Box", "Text"), "bounds" to listOf(0, 0, 10, 10), "previewId" to "Card1")))
        check("viewer.point.ambiguous", post("/viewer/point", mapOf("fileName" to "Dup.kt", "line" to 1, "bounds" to listOf(0, 0, 10, 10), "previewId" to "Card0")))
        check("viewer.state.choice", get("/viewer/state"))
        val pick = ((runBlocking { viewer.current() }.choice ?: error("후보 고르기가 안 섰다")).candidates.first())
        check("viewer.choose", post("/viewer/choose", mapOf("path" to pick)))
        check("viewer.point.unknown", post("/viewer/point", mapOf("fileName" to "Nope.kt", "line" to 1)))
        fx.renderer.frames.add(Frame(false, true, Bitmap(100, 100, IntArray(100 * 100)), 0, 0, 0))
        check("viewer.focus", post("/viewer/focus", mapOf("index" to 0)))
        runBlocking { viewer.drain() }
        awaitUntil("라이브 화면 크기") { runBlocking { viewer.current() }.focus?.liveWidth == 100 }
        check("viewer.state.focus", get("/viewer/state"))
        post("/viewer/resize", mapOf("size" to "s26-land"))
        runBlocking { viewer.drain() }
        awaitDevice("s26")
        check("viewer.state.device-android", get("/viewer/state"))
        check("status.device-android", settledStatus())
        post("/viewer/resize", mapOf("device" to "duo", "folded" to true))
        runBlocking { viewer.drain() }
        awaitDevice("duo")
        check("viewer.state.device-ios", get("/viewer/state"))
        check("status.device-ios", settledStatus())
        post("/viewer/resize", mapOf("size" to "original"))
        runBlocking { viewer.drain() }
        post("/viewer/systemUi", mapOf("systemUi" to "on"))
        runBlocking { viewer.drain() }
        check("viewer.state.system-ui-common", get("/viewer/state"))
        check("status.system-ui-common", settledStatus())
        check("viewer.touch", post("/viewer/touch", mapOf("type" to "tap", "x" to 5, "y" to 5)))
        check("viewer.exit", post("/viewer/exit", emptyMap()))
        runBlocking { viewer.drain() }

        check("focus.on", post("/focus", mapOf("index" to 0, "on" to true)))
        awaitUntil("SSE 의 정착 줄") { events.any { event -> event["type"] == "state" && (event["state"] as? Map<*, *>)?.get("settle") is Map<*, *> } }
        check("card.aside", post("/card", mapOf("index" to 1, "force" to true)))
        check("focus.off", post("/focus", mapOf("index" to 0, "off" to true)))

        check("reload", post("/reload", mapOf("files" to listOf(path))))
        ws.awaitBoardFilled()
        check("wait", post("/wait", mapOf("files" to listOf(path), "timeout" to 5)))
        check("wait.detail", post("/wait", mapOf("files" to listOf(path), "timeout" to 5, "detail" to true)))

        post("/focus", mapOf("index" to 0, "on" to true))
        val asides = java.util.concurrent.CountDownLatch(1)
        fx.renderer.asideGate = asides
        post("/reload", mapOf("files" to listOf(path)))
        check("wait.interactive", post("/wait", mapOf("files" to listOf(path), "timeout" to 1)))
        fx.renderer.asideGate = null
        asides.countDown()
        post("/focus", mapOf("index" to 0, "off" to true))
        ws.awaitBoardFilled()
        post("/focus", mapOf("index" to 0, "on" to true))
        post("/reload", mapOf("files" to listOf(path)))
        ws.state.awaitState("다시 읽은 한 장의 정착") { it.lastResult is prevue.domain.model.Settled }
        fx.compiler.ok = false
        post("/reload", mapOf("files" to listOf(path)))
        misses += checkState("error") { it["screen"] == "focus" && it["error"] != null }
        fx.compiler.ok = true
        post("/reload", mapOf("files" to listOf(path)))
        post("/focus", mapOf("index" to 0, "off" to true))
        ws.awaitBoardFilled()

        fx.compiler.ok = false
        check("reload.compile-failure", post("/reload", mapOf("files" to listOf(path))))
        check("wait.compile-failure", post("/wait", mapOf("files" to listOf(path), "timeout" to 5)))
        misses += checkState("stale") { it["screen"] == "board" && it["busy"] == false && (it["stale"] as List<*>).isNotEmpty() }
        fx.compiler.ok = true
        post("/reload", mapOf("files" to listOf(path))); ws.awaitBoardFilled()

        val built = prevue.domain.model.BuildChange(own = listOf(BuildOutput(File(fx.root, "app/build/classes").absolutePath)), outputsExist = true)
        runBlocking { uc.externalBuilds.applyBuild(built, done = false) }
        check("wait.build-pending", post("/wait", mapOf("files" to listOf(path), "timeout" to 0.05)))
        runBlocking { uc.externalBuilds.applyBuild(built, done = true) }
        ws.awaitBoardFilled()

        fx.file.setLastModified(System.currentTimeMillis() + 3_600_000)
        check("wait.timeout", post("/wait", mapOf("files" to listOf(path), "timeout" to 0.05)))

        val other = fx.previewFile("Other")
        fx.renderer.hold = java.util.concurrent.CountDownLatch(1)
        fx.renderer.holdAfter = fx.renderer.shown.size + 1
        check("show.tab", post("/show", mapOf("target" to other.path, "by" to "agent", "timeout" to 0.05)))
        misses += checkState("busy") { it["busy"] == true && ((it["boardNote"] as? Map<*, *>)?.get("a") as? Map<*, *>)?.get("drawn") == 1L }
        fx.renderer.holdAfter = Int.MAX_VALUE; fx.renderer.hold.countDown()
        ws.awaitBoardFilled()
        check("status.tabs", settledStatus())
        check("viewer.tab", post("/viewer/tab", mapOf("key" to fx.file.canonicalPath)))
        runBlocking { viewer.drain(); uc.boards.awaitFills() }
        check("viewer.state.tabs", get("/viewer/state"))
        check("close", post("/close", mapOf("target" to other.path)))
        ws.awaitBoardFilled()
        check("close.unknown", post("/close", mapOf("target" to other.path)))
        check("viewer.close", post("/viewer/close", mapOf("key" to other.canonicalPath)))
        runBlocking { viewer.drain() }
        check("viewer.open", post("/viewer/open", mapOf("file" to other.path)))
        runBlocking { viewer.drain() }
        ws.awaitBoardFilled()
        check("viewer.open.current", post("/viewer/open", mapOf("file" to other.path, "fn" to "Other1")))
        runBlocking { viewer.drain() }
        val tabKeys = ws.now.tabs.map { it.key }
        val alias = Files.createSymbolicLink(File(fx.root, "Alias.kt").toPath(), other.toPath())
        check("viewer.open.current", post("/viewer/open", mapOf("file" to alias.toString(), "fn" to "Other1")))
        runBlocking { viewer.drain() }
        if (ws.now.tabs.map { it.key } != tabKeys) misses += "viewer.open: 같은 소스의 링크가 새 탭을 열었다"
        check("viewer.open.fn", post("/viewer/open", mapOf("file" to path, "fn" to "Card1")))
        runBlocking { viewer.drain() }
        ws.awaitBoardFilled()
        check("viewer.open.fn.none", post("/viewer/open", mapOf("file" to path, "fn" to "없는함수")))
        check("viewer.open.none", post("/viewer/open", mapOf("file" to java.io.File(fx.srcRoot, "a/Dup.kt").path)))
        val elsewhere = java.io.File(fx.root, "other-app/src/X.kt").apply { parentFile.mkdirs(); writeText("package x\n") }
        check("viewer.open.other", post("/viewer/open", mapOf("file" to elsewhere.path)))

        check("show.fqn", post("/show", mapOf("target" to "demo.CardsKt.Card0")))
        check("board.fqn", get("/board"))
        check("show.error", post("/show", mapOf("target" to "/없는/파일")))
        check("show.missing-target", post("/show", emptyMap()))
        check("focus.error.device", post("/focus", mapOf("index" to 0, "on" to true, "device" to "nope")))
        check("focus.error.size-without-on", post("/focus", mapOf("index" to 0, "off" to true, "size" to "400x500")))
        check("unknown", post("/nope", emptyMap()))

        val server = request("GET", "/server", null)
        if (server.first != 200) misses += "server: $server"
        val stream = URI("http://127.0.0.1:$port/stream").toURL().openConnection() as HttpURLConnection
        if (stream.contentType?.startsWith("multipart/x-mixed-replace") != true) misses += "stream: ${stream.contentType}"
        stream.disconnect()

        fun unversioned(state: Any?) = (state as? Map<*, *>)?.minus(listOf("version", "boot"))
        awaitUntil("SSE 가 지금 화면 상태에 닿기") { unversioned(events.lastOrNull { it["type"] == "state" }?.get("state")) == unversioned(get("/viewer/state").second) }
        misses += compareEvents()

        if (misses.isNotEmpty()) fail<Unit>("계약이 어긋났다 — 의도한 변화면 -PcontractUpdate=true:\n" + misses.joinToString("\n"))
    }

    private fun awaitDevice(id: String) = awaitUntil("$id 자세와 응답 준비") {
        val status = uc.status.read()
        val size = status.size as? prevue.domain.model.ScreenSize.Device
        size?.model?.id == id && status.work == null && ws.now.postures?.next(size) == null && ws.now.postures != null
    }

    private fun awaitIndex(): Pair<Int, Any?> {
        eventually { (get("/project-files.json").second as Map<*, *>).isNotEmpty() }
        return get("/project-files.json")
    }

    private fun checkState(name: String, ready: (Map<*, *>) -> Boolean): List<String> {
        var state = get("/viewer/state")
        awaitUntil("뷰어 상태 $name") {
            state = get("/viewer/state")
            ready(state.second as Map<*, *>)
        }
        return compare("viewer.state.$name", state.first, state.second)
    }

    private fun compare(name: String, code: Int, body: Any?): List<String> {
        val actual = mapOf("status" to code, "schema" to schema(body))
        val file = File(dir, "$name.json")
        if (update) { write(file, actual + mapOf("example" to normalize(body))); return emptyList() }
        if (!file.isFile) return listOf("$name: src/test/contract/$name.json 이 없다")
        @Suppress("UNCHECKED_CAST")
        val want = Json.parse(file.readText()) as Map<String, Any?>
        val diffs = ArrayList<String>()
        if ((want["status"] as Number).toInt() != code) diffs += "$name: 상태 ${want["status"]} → $code"
        diff("$name:", want["schema"], actual["schema"], diffs)
        return diffs
    }

    private fun compareEvents(): List<String> {
        val byType = events.groupBy { it["type"].toString() }.toSortedMap()
            .mapValues { (_, evs) -> evs.map { schema(it) }.reduce(::union) }
        val file = File(dir, "events.json")
        @Suppress("UNCHECKED_CAST")
        val want = if (file.isFile) Json.parse(file.readText()) as Map<String, Map<String, Any?>> else null
        val known = want?.get("example")
        if (update) {
            val state = listOfNotNull(known?.get("state"), byType["state"]).reduce(::union)
            return compare("events", 200, byType + ("state" to state))
        }
        if (want == null || known == null) return listOf("events: src/test/contract/events.json 이 없다")
        val diffs = ArrayList<String>()
        diff("events:", want["schema"]!! - "state", schema(byType - "state"), diffs)
        if (byType["state"] == null) diffs += "events:state 빠짐"
        else fits("events:state.", known["state"], byType["state"], diffs)
        return diffs
    }

    private fun fits(at: String, want: Any?, got: Any?, out: MutableList<String>) {
        fun types(value: Any?) = when (value) {
            is String -> value.split('|').toSet()
            is Map<*, *> -> (value["|"] as? String)?.split('|')?.toSet().orEmpty() + "object"
            is List<*> -> setOf("array")
            else -> setOf(value.toString())
        }
        when {
            want is Map<*, *> && got is Map<*, *> -> got.keys.map { it.toString() }.sorted().forEach { k ->
                when {
                    k == "|" -> fits(at + "|", want["|"] ?: "", got["|"], out)
                    k !in want -> out += "$at$k 새로 생김 (${got[k]})"
                    else -> fits("$at$k.", want[k], got[k], out)
                }
            }
            want is List<*> && got is List<*> -> if (got.single() != "empty") {
                if (want.single() == "empty") out += "${at}[] 새로 생김 (${got.single()})" else fits("$at[].", want.single(), got.single(), out)
            }
            else -> (types(got) - types(want) - "empty").takeIf { it.isNotEmpty() }?.let { out += "${at.removeSuffix(".")} 새 타입 $it" }
        }
    }

    private fun diff(at: String, want: Any?, got: Any?, out: MutableList<String>) {
        if (want is Map<*, *> && got is Map<*, *>) {
            (want.keys + got.keys).map { it.toString() }.sorted().distinct().forEach { k ->
                when {
                    k !in got -> out += "$at$k 빠짐"
                    k !in want -> out += "$at$k 새로 생김 (${got[k]})"
                    else -> diff("$at$k.", want[k], got[k], out)
                }
            }
        } else if (want is List<*> && got is List<*> && want.size == 1 && got.size == 1) diff("$at[].", want[0], got[0], out)
        else if (want != got) out += "${at.removeSuffix(".")} ${Json.str(want)} → ${Json.str(got)}"
    }

    private fun schema(value: Any?): Any = when (value) {
        null -> "null"
        is String -> "string"
        is Boolean -> "boolean"
        is Number -> "number"
        is Map<*, *> -> value.entries.associate { it.key.toString() to schema(it.value) }.toSortedMap()
        is List<*> -> listOf(value.map { schema(it) }.reduceOrNull(::union) ?: "empty")
        else -> value.javaClass.simpleName
    }

    private fun union(one: Any, other: Any): Any = when {
        one == other -> one
        one is Map<*, *> && other is Map<*, *> -> (one.keys + other.keys).associate { k ->
            k.toString() to (if (k in one && k in other) union(one[k]!!, other[k]!!) else (one[k] ?: other[k])!!)
        }.toSortedMap()
        one is List<*> && other is List<*> -> listOf(union(one.single()!!, other.single()!!))
        one is String && other is String -> (one.split('|') + other.split('|')).distinct().sorted().joinToString("|")
        one is Map<*, *> && other is String -> union(one, mapOf("|" to other))
        one is String && other is Map<*, *> -> union(mapOf("|" to one), other)
        else -> error("합칠 수 없는 스키마: $one / $other")
    }

    private fun normalize(value: Any?): Any? = when (value) {
        is String -> value.replace(fx.root.path, "<repo>").replace(fx.root.parent, "<tmp>").replace(fx.root.name, "<repo-name>").replace(Regex("""\?t=\d+"""), "?t=<t>").replace(Regex("""/gallery/shot/[0-9a-f]{16}-"""), "/gallery/shot/<key>-")
            .replace(Regex("""[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"""), "<boot>")
            .replace(Regex("""\d{4}-\d\d-\d\dT[\d:.]+Z"""), "<at>").replace("127.0.0.1:$port", "127.0.0.1:<port>")
            .replace(Regex("""\b\d\d:\d\d:\d\d\b"""), "<hh:mm:ss>").replace(Regex("""\b\d+(ms|(\.\d+)?s)\b"""), "<took>")
        is Map<*, *> -> value.entries.associate { (k, x) ->
            normalize(k).toString() to when {
                k == "bounds" && x is List<*> -> x.map { normalize(it) }
                x is Number && x.toLong() >= 0 && k in VOLATILE -> 0
                else -> normalize(x)
            }
        }
        is List<*> -> value.take(3).map { normalize(it) }
        is Number -> if (value == port.toLong()) "<port>" else value
        else -> value
    }

    private fun write(file: File, value: Any?) { file.parentFile.mkdirs(); file.writeText(pretty(value, "") + "\n") }

    private fun pretty(value: Any?, ind: String): String = when (value) {
        is Map<*, *> -> if (value.isEmpty()) "{}" else value.entries.joinToString(",\n", "{\n", "\n$ind}") { (k, x) -> "$ind  ${Json.str(k.toString())}: ${pretty(x, "$ind  ")}" }
        is List<*> -> if (value.isEmpty()) "[]" else value.joinToString(",\n", "[\n", "\n$ind]") { "$ind  ${pretty(it, "$ind  ")}" }
        else -> Json.str(value)
    }

    private fun get(path: String) = request("GET", path, null)
    private fun post(path: String, body: Map<String, Any?>) = request("POST", path, Json.str(body))

    private fun request(method: String, path: String, body: String?): Pair<Int, Any?> {
        val connection = URI("http://127.0.0.1:$port$path").toURL().openConnection() as HttpURLConnection
        connection.requestMethod = method
        connection.setRequestProperty("Content-Type", "application/json")
        if (body != null) { connection.doOutput = true; connection.outputStream.use { it.write(body.toByteArray(UTF_8)) } }
        val code = connection.responseCode
        val text = (if (code < 400) connection.inputStream else connection.errorStream)?.use { it.readBytes().toString(UTF_8) }.orEmpty()
        connection.disconnect()
        return code to (if (text.isBlank()) null else Json.parse(text))
    }
}

private val VOLATILE = setOf(
    "bootstrapMs", "burstMs", "coldMs", "encodeMs", "renderMs", "taskMs", "tickMs", "totalMs", "waitedMs", "ms",
    "heapUsedMb", "version", "mtime", "at",
)
