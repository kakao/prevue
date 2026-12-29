package prevue.infrastructure.controller.http.mapper

import prevue.server.fake.asSourceFile
import java.io.File
import java.time.Instant
import prevue.domain.model.LastResult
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
        val preview = SourceId("/repo/Screen.kt")
        val lib = "/repo/My Lib.kt"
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

    @Test fun `포커스된 필드가 없을 때의 문구`() {
        assertEquals(
            mapOf("ok" to false, "error" to "포커스된 텍스트 필드가 없다 — touch의 at 인자에 파일:라인을 지정해 필드를 먼저 누른다", "why" to "x"),
            TypeResult.NoField("x").toJson(),
        )
    }

    @Test fun `시맨틱은 Compose 이름 그대로, 값 있는 키만, 동작은 배열 하나`() {
        val s = Semantics(
            text = "행 3", role = "Checkbox", toggleableState = "Off", selected = false,
            progress = Progress(0.3f, 0f, 1f, 0), actions = setOf("setText", "click"),
        )
        assertEquals(
            mapOf(
                "text" to "행 3", "role" to "Checkbox", "selected" to false, "toggleableState" to "Off",
                "progress" to mapOf("current" to 0.3f, "min" to 0f, "max" to 1f), "actions" to listOf("click", "setText"),
            ),
            s.toJson(),
        )
        assertEquals(mapOf("heading" to true, "disabled" to true, "focused" to true), Semantics(heading = true, disabled = true, focused = true).toJson())
        assertEquals(mapOf("current" to 2f, "min" to 0f, "max" to 4f, "steps" to 3), Semantics(progress = Progress(2f, 0f, 4f, 3)).toJson()["progress"])
    }

    @Test fun `탭은 KMP 소스 세트가 있을 때만 싣는다`() {
        val f = File("/r/feature/a/src/commonMain/kotlin/Screen.kt")
        assertEquals("commonMain", TabView(f.path, f.asSourceFile(":feature:a"), ":feature:a", active = true, stale = false, sourceSet = "commonMain").toJson()["sourceSet"])
        assertEquals(false, TabView(f.path, f.asSourceFile(":app"), ":app", active = true, stale = false).toJson().containsKey("sourceSet"))
    }

    @Test fun `아이템은 없는 값을 싣지 않는다`() {
        assertEquals(mapOf("index" to 6007, "box" to listOf(1, 2, 3, 4), "visible" to 1.0), SeenItem(6007, null, listOf(1, 2, 3, 4), 1.0, null, null).toJson())
        assertEquals(mapOf("index" to 0, "key" to 1), GoneItem(0, 1, null).toJson())
    }
}
