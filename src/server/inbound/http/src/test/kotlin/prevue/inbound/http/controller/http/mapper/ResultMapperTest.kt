package prevue.inbound.http.controller.http.mapper

import prevue.server.fake.asSourceFile
import java.io.File
import java.time.Instant
import prevue.application.service.WorkspaceStatus.BoardSnapshot
import prevue.application.service.Boards.CardSnapshot
import prevue.domain.model.Board
import prevue.domain.model.Card
import prevue.domain.model.CardResult
import prevue.domain.model.EngineStats
import prevue.domain.model.LastResult
import prevue.domain.model.ModuleInfo
import prevue.domain.model.SkipReason
import prevue.domain.model.Status
import prevue.domain.model.Verbatim
import prevue.domain.model.PreviewSpec
import prevue.domain.model.ReloadResult
import prevue.domain.model.RenderArtifact
import prevue.domain.model.RenderOutput
import prevue.domain.model.Settled
import prevue.domain.model.Shot
import prevue.domain.model.ShowResult
import prevue.domain.model.TabMove
import prevue.domain.model.Coverer
import prevue.domain.model.SourceId
import prevue.domain.model.CompileResult
import prevue.domain.policy.CompileOrder
import prevue.domain.policy.StaleReasons
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import prevue.domain.model.Progress
import prevue.domain.model.Semantics
import prevue.domain.model.ViewNode
import prevue.domain.model.GoneItem
import prevue.domain.model.TabView
import prevue.domain.model.SeenItem
import prevue.domain.model.Miss
import prevue.domain.model.TypeResult
import prevue.domain.policy.NodeTarget

class ResultMapperTest {
    private val node = ViewNode("Row", "Cards.kt", 3, 0, 0, 10, 10)

    private val file = File("/repo/A.kt").asSourceFile()
    private val preview = PreviewSpec("com.x.A", "A", emptyMap(), file.id, 0)
    private val shot = Shot(
        RenderOutput(true, preview, RenderArtifact("/A.png", "A.png"), null, 1, 1, 1, 1, "SUCCESS", null, null, false),
        null, 1, "agent", 1,
    )
    private val stale = mapOf(StaleReasons.RESOURCES to StaleReasons.resources(Instant.EPOCH, listOf("icon.png"), file.id))

    private fun image(body: Map<*, *>, ok: Boolean, rendered: Boolean?, fresh: Boolean?) {
        assertEquals(mapOf("ok" to ok, "rendered" to rendered, "fresh" to fresh), body.filterKeys { it == "ok" || it == "rendered" || it == "fresh" })
    }

    @Test fun `최신 그림과 저장 영향 불명과 실패는 직접 렌더와 갱신과 카드 캐시와 보드에서 일치한다`() {
        val failure = shot.copy(out = shot.out.copy(ok = false, image = null, thumbnail = null, status = "ERROR"))
        for ((shown, fresh) in listOf(ShowResult(shot, emptyMap()) to true, ShowResult(shot, stale) to null, ShowResult(failure, stale) to null)) {
            val drawn = CardResult.Drawn(0, shown.shot)
            val card = CardSnapshot(drawn, shown.stale, previous = false, changed = true)
            val cached = card.copy(result = drawn.copy(cached = true), changed = null)
            for (body in listOf(shown.assessedJson(), ReloadResult.Rendered(shown).assessedJson(), card.toJson(), cached.toJson())) {
                image(body, fresh == true, shown.ok, fresh)
                assertEquals(shown.stale.staleJson(), body["stale"])
            }
            val view = Board(file, listOf(Card(preview).record(0, drawn)), 0).view()
            val board = BoardSnapshot(view, shown.stale).toJson()
            image(board, true, shown.ok, fresh)
            val row = (board["cards"] as List<*>).single() as Map<*, *>
            assertEquals(mapOf("rendered" to shown.ok, "fresh" to fresh), row.filterKeys { it in setOf("ok", "stale", "rendered", "fresh") })
            assertEquals(true, cached.toJson()["cached"])
            assertEquals(true, card.toJson()["changed"])
        }
    }

    @Test fun `미시도는 명시적인 null이고 변경 없음만 갱신에 성공한다`() {
        val files = listOf("Common.kt")
        val reason = StaleReasons.expectActual(Instant.EPOCH, files)
        val shared = mapOf(StaleReasons.EXPECT_ACTUAL to reason)
        val compile = CompileResult(false, "ERROR", "failed", 1, files)
        for (result in listOf(
            ReloadResult.CompileFailed(preview, compile, stale, 1, "save", null),
            ReloadResult.ResourcesStale(files, Verbatim("resources"), stale),
            ReloadResult.NeedsGradleBuild(files, reason.what, shared),
        )) {
            val body = result.assessedJson()
            image(body, false, null, null)
            assertEquals(if (result is ReloadResult.NeedsGradleBuild) shared.staleJson() else stale.staleJson(), body["stale"])
        }
        image(ReloadResult.NothingShown.assessedJson(), false, null, null)
        val same = ReloadResult.Unchanged(files).assessedJson()
        image(same, true, null, null)
        assertEquals(true, same["unchanged"])
        val pending = CardSnapshot(CardResult.Pending(0), stale, previous = false, changed = null)
        image(pending.toJson(), false, null, null)
        image(pending.copy(result = CardResult.Skipped(0, SkipReason.RELOAD)).toJson(), false, null, null)
        image(pending.copy(result = CardResult.WriteFailed(0, Verbatim("write"), cached = true)).toJson(), false, false, null)
    }

    @Test fun `상태 조회는 마지막 그림과 보드의 실패와 무관하게 성공하고 최신 저장 사유를 반영한다`() {
        val drawn = CardResult.Drawn(0, shot)
        val old = Card(preview).record(0, drawn)
        val broken = Card(preview).record(1, CardResult.WriteFailed(1, Verbatim("write")))
        val view = Board(file, listOf(old, broken), 0, gen = 1).view()
        val status = Status(
            module = ModuleInfo("/repo", ":app", "debug", "app", null, null),
            preview = preview, shownBy = "", shownAt = "", board = view, interactive = false, reloadPending = false,
            selection = null, tabs = emptyList(), renderModules = emptyList(), stale = stale, last = Settled(shot, emptyMap(), emptyMap()), lastPrevious = true,
            engine = EngineStats(false, 0, 0, 0, "", "", 0, 0, null, 0, 0), watch = null, lastRenderMs = 0,
        )
        val body = status.toJson()
        assertEquals(true, body["ok"])
        image(body["last"] as Map<*, *>, false, true, false)
        val independent = status.copy(lastPrevious = false).toJson()
        image(independent["last"] as Map<*, *>, false, true, null)
        val empty = status.copy(last = null, board = null).toJson()
        assertEquals(true, empty["ok"])
        image(empty["last"] as Map<*, *>, false, null, null)
        val board = body["board"] as Map<*, *>
        assertEquals(BoardSnapshot(view, stale).toJson() - setOf("ok", "stale"), board)
        assertEquals(listOf(false, false), listOf(board["rendered"], board["fresh"]))
        image(CardSnapshot(drawn, stale, previous = true, changed = null).toJson(), false, true, false)
        assertEquals(listOf(true, false), ((board["cards"] as List<*>).first() as Map<*, *>).let { listOf(it["rendered"], it["fresh"]) })
        val failed = status.copy(last = ShowResult(shot.copy(out = shot.out.copy(ok = false)), stale)).toJson()
        assertEquals(true, failed["ok"])
        image(failed["last"] as Map<*, *>, false, false, null)
    }

    @Test fun `같은 그림에서도 탭 이동과 정착 통계와 컴파일 오류는 해당 결과에만 남는다`() {
        val preview = PreviewSpec("com.x.A", "A", emptyMap(), null, 0)
        val out = RenderOutput(
            true, preview, RenderArtifact("/out/A.png", "A.png"), RenderArtifact("/out/A.json", "A.json"),
            10, 20, 1, 2, "SUCCESS", null, null, false,
        )
        val shot = Shot(out, null, 3, "viewer", 7)
        val stats = mapOf("frames" to 42)
        val shown: LastResult = ShowResult(shot, emptyMap(), tab = TabMove.SWITCHED, closedTab = "old", frames = 3)
        val settled: LastResult = Settled(shot, emptyMap(), stats)
        val show = shown.toJson()
        val settle = settled.toJson()
        for (result in listOf(show, settle)) {
            assertEquals("/A.png?t=7", result["imageUrl"])
            assertEquals("/A.json?t=7", result["treeUrl"])
            assertEquals(true, result["ok"])
        }
        assertEquals("switched", show["tab"])
        assertEquals("old", show["closedTab"])
        assertEquals(3, show["frames"])
        assertEquals(stats, settle["frames"])
        assertEquals(emptySet<String>(), settle.keys.intersect(setOf("tab", "closedTab", "compile")))

        val compile = CompileResult(false, "ERROR", "unresolved", 1, emptyList())
        val failed: LastResult = ReloadResult.CompileFailed(preview, compile, emptyMap(), 1, "save", null)
        val error = failed.toJson()
        assertEquals("COMPILE", error["failure"])
        assertEquals("unresolved", error["message"])
        assertEquals(emptySet<String>(), error.keys.intersect(setOf("imageUrl", "treeUrl", "tab", "frames")))
    }

    @Test fun `원인별로 확정된 소스만 복구 호출에 넣는다`() {
        val now = Instant.EPOCH
        val preview = SourceId(File("repo/Screen.kt").absolutePath)
        val lib = File("repo/My Lib.kt").absolutePath
        val hint = CompileOrder.hint(CompileResult(false, "ERROR", "failed", 1, listOf(lib), ":lib", ":app"))
        val reasons = mapOf(
            "compile" to StaleReasons.compileFailed(now, listOf(lib), "failed", hint),
            "resources" to StaleReasons.resources(now, listOf("icon.png"), preview),
            "build" to StaleReasons.classPending(now, listOf("output"), preview, null),
        ).staleJson()
        fun doctor(file: String) = mapOf("tool" to "doctor", "arguments" to mapOf("file" to file))
        assertEquals(doctor(preview.location), StaleReasons.buildFiles(now, listOf("build.gradle"), preview).toJson()["remedyCall"])
        assertEquals(doctor(lib), reasons.getValue("compile")["remedyCall"])
        assertEquals(doctor(preview.location), reasons.getValue("resources")["remedyCall"])
        assertEquals(mapOf("tool" to "reload", "arguments" to mapOf("files" to listOf(preview.location))), reasons.getValue("build")["remedyCall"])
        assertEquals(null, StaleReasons.resources(now, listOf("icon.png"), null).toJson()["remedyCall"])
        assertEquals(null, StaleReasons.compileFailed(now, listOf(lib), "failed").toJson()["remedyCall"])
    }

    @Test fun `겨냥이 빗나간 문구`() {
        assertEquals(
            "Cards.kt:3 에 노드가 2개다 — #N 으로 고른다(목록 아이템은 목록 전체에서 N번째, 아니면 읽는 순서)",
            Miss.Choose("Cards.kt:3", NodeTarget.inReadingOrder(listOf(node, node))).toJson()["error"],
        )
        assertEquals("choose", Miss.Choose("Cards.kt:3", NodeTarget.inReadingOrder(listOf(node))).toJson()["need"])
        assertEquals(
            "Cards.kt:3#40 은 지금 화면에 없다",
            Miss.OffScreen("Cards.kt:3#40", emptyList()).toJson()["error"],
        )
        assertEquals(
            "Cards.kt:3#25 — 그 줄의 후보는 2개다(읽는 순서, 마지막 Cards.kt:3#2). 게으른 목록의 아이템이면 목록 순번을 못 읽은 것이다 — matches 에서 다시 고른다",
            Miss.NoSuch("Cards.kt:3#25", 25, NodeTarget.inReadingOrder(listOf(node, node))).toJson()["error"],
        )
        assertEquals("Cards.kt:3#30 — 목록은 25개다", Miss.NoSuch("Cards.kt:3#30", 30, NodeTarget.inReadingOrder(listOf(node)), 25).toJson()["error"])
        assertEquals("Cards.kt:3 의 노드가 지금 화면의 트리에 없다", Miss.Missing("Cards.kt:3").toJson()["error"])
    }

    @Test fun `덮인 겨냥은 덮은 요소를 싣고 코드 위치를 모르면 뺀다`() {
        val covered = "Chips.kt:3#1 가운데의 터치를 다른 요소가 받아 누르지 않았다 — 가려졌으면 scroll로 드러내거나 덮은 팝업을 닫은 뒤 다시 누른다"
        val box = listOf(0, 0, 10, 10)
        assertEquals(
            mapOf(
                "ok" to false, "error" to "$covered. 그 요소를 누르려면 coveredBy의 at으로 겨냥한다",
                "coveredBy" to mapOf("at" to "Bar.kt:7", "name" to "Button", "bounds" to box),
            ),
            Miss.Covered("Chips.kt:3#1", Coverer("Bar.kt:7", "Button", box)).toJson(),
        )
        assertEquals(
            mapOf("ok" to false, "error" to covered, "coveredBy" to mapOf("name" to "Surface", "bounds" to box)),
            Miss.Covered("Chips.kt:3#1", Coverer(null, "Surface", box)).toJson(),
        )
        assertEquals(mapOf("ok" to false, "error" to covered), Miss.Covered("Chips.kt:3#1", null).toJson())
        assertEquals(422, Miss.Covered("Chips.kt:3#1", null).status())
    }

    @Test fun `다른 창 뒤의 목록이라 굴리지 않으면 그 창을 알린다`() {
        val box = listOf(0, 10, 20, 30)
        val behind = "List.kt:3 위에 다른 창(팝업 · 다이얼로그)이 떠 있어 굴리지 않았다 — 그 창을 닫거나, at 없이 불러 그 창을 굴린다"
        assertEquals(
            mapOf("ok" to false, "error" to behind, "coveredBy" to mapOf("name" to "Dialog", "bounds" to box)),
            Miss.Behind("List.kt:3", Coverer(null, "Dialog", box)).toJson(),
        )
        assertEquals(mapOf("ok" to false, "error" to behind), Miss.Behind("List.kt:3", null).toJson())
        assertEquals(422, Miss.Behind("List.kt:3", null).status())
    }

    @Test fun `포커스된 필드가 없을 때의 문구`() {
        assertEquals(
            mapOf("ok" to false, "error" to "포커스된 텍스트 필드가 없다 — touch의 at 인자에 파일:라인을 지정해 필드를 먼저 누른다", "why" to "x"),
            TypeResult.NoField("x").toJson(),
        )
    }

    @Test fun `시맨틱은 Compose 이름 그대로, 값 있는 키만, 동작은 배열 하나`() {
        val semantics = Semantics(
            text = "행 3", role = "Checkbox", toggleableState = "Off", selected = false,
            progress = Progress(0.3f, 0f, 1f, 0), actions = setOf("setText", "click"),
        )
        assertEquals(
            mapOf(
                "text" to "행 3", "role" to "Checkbox", "selected" to false, "toggleableState" to "Off",
                "progress" to mapOf("current" to 0.3f, "min" to 0f, "max" to 1f), "actions" to listOf("click", "setText"),
            ),
            semantics.toJson(),
        )
        assertEquals(mapOf("heading" to true, "disabled" to true, "focused" to true), Semantics(heading = true, disabled = true, focused = true).toJson())
        assertEquals(mapOf("current" to 2f, "min" to 0f, "max" to 4f, "steps" to 3), Semantics(progress = Progress(2f, 0f, 4f, 3)).toJson()["progress"])
    }

    @Test fun `탭은 KMP 소스 세트가 있을 때만 싣는다`() {
        val file = File("/r/feature/a/src/commonMain/kotlin/Screen.kt")
        assertEquals("commonMain", TabView(file.path, file.asSourceFile(":feature:a"), ":feature:a", active = true, stale = false, sourceSet = "commonMain").toJson()["sourceSet"])
        assertEquals(false, TabView(file.path, file.asSourceFile(":app"), ":app", active = true, stale = false).toJson().containsKey("sourceSet"))
    }

    @Test fun `아이템은 없는 값을 싣지 않는다`() {
        assertEquals(mapOf("index" to 6007, "box" to listOf(1, 2, 3, 4), "visible" to 1.0), SeenItem(6007, null, listOf(1, 2, 3, 4), 1.0, null, null).toJson())
        assertEquals(mapOf("index" to 0, "key" to 1), GoneItem(0, 1, null).toJson())
    }
}
