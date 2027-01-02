package prevue.inbound.http.controller.browser

import prevue.server.fake.asSourceFile
import prevue.application.service.PreviewCatalog.Listing
import prevue.domain.model.phrase
import prevue.domain.model.lines
import prevue.domain.model.RenderArtifact
import java.io.File
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.PreviewFile
import prevue.domain.model.PreviewIndex
import prevue.domain.model.PreviewSpec
import prevue.domain.model.StaleReason
import prevue.domain.model.Verbatim
import prevue.domain.model.CompileResult
import prevue.domain.model.FailureKind
import prevue.domain.model.RenderOutput
import prevue.domain.model.Board
import prevue.domain.model.CardResult
import prevue.domain.model.CardWrite
import prevue.domain.model.RenderFact
import prevue.domain.policy.RenderPolicy
import prevue.domain.model.BoardFill
import prevue.domain.model.BoardView
import prevue.domain.model.CardView
import prevue.domain.model.EngineStats
import prevue.domain.model.LastResult
import prevue.domain.model.ModuleInfo
import prevue.domain.model.ReloadResult
import prevue.domain.model.SaveTiming
import prevue.domain.model.Settled
import prevue.domain.model.ScreenSize
import prevue.domain.model.Shot
import prevue.domain.model.ShowResult
import prevue.domain.model.Status
import prevue.domain.model.Vacancy
import prevue.domain.model.TabView
import prevue.domain.model.Work

class BrowserStatesTest {
    private val side = ViewerSide(stillStamp = 11)

    private fun build(current: Status, viewer: ViewerSide = side, zone: java.time.ZoneId = java.time.ZoneId.systemDefault()): BrowserState = BrowserStates.build(current, viewer, 7, zone)

    @Test fun `탭 이름 — 겹칠 때만 모듈을 붙인다`() {
        val root = "/r/wt-a"
        val tabs = listOf(
            TabView("$root/feature/a/Screen.kt", File("$root/feature/a/Screen.kt").asSourceFile(":feature:a"), ":feature:a", active = true, stale = false),
            TabView("$root/core/ui/Screen.kt", File("$root/core/ui/Screen.kt").asSourceFile(":core:ui"), ":core:ui", active = false, stale = true),
            TabView("$root/core/ui/Card.kt", File("$root/core/ui/Card.kt").asSourceFile(":core:ui"), ":core:ui", active = false, stale = false),
        )
        val chips = build(status().copy(tabs = tabs)).tabs
        assertEquals(listOf("Screen", "Screen", "Card"), chips.map { it.name })
        assertEquals(listOf("feature:a", "core:ui", null), chips.map { it.module })
        assertEquals("core/ui/Card.kt", chips[2].title)
        assertEquals(listOf(true, false, false), chips.map { it.active })
        assertTrue(chips[1].stale)
    }

    @Test fun `파일 목록과 탭은 저장소 아래만 상대 경로로 보이고 파일 키는 유지한다`() {
        val root = File("work/repo").canonicalFile
        val file = File(root, "app/src/Screen.kt").asSourceFile()
        val outside = File(root.parentFile, "repo-other/Card.kt").canonicalFile
        val repo = root.path + File.separator
        val index = PreviewIndex(listOf(PreviewFile(file, 1, listOf("Screen"), emptyMap())), emptyMap(), emptyMap())
        val row = (previewFilesJson(Listing.Ready(index), repo)["files"] as List<*>).single() as Map<*, *>
        assertEquals(file.id.location, row["path"])
        assertEquals("app/src/Screen.kt", row["rel"])

        val tabs = listOf(file, outside.asSourceFile()).map { TabView(it.id.location, it, ":app", active = it == file, stale = false) }
        val current = status(tabs = tabs)
        val state = build(current.copy(module = current.module.copy(repo = repo)))
        assertEquals(root.parent + File.separator, state.header.repoPrefix)
        assertEquals("repo", state.header.repoLeaf)
        assertEquals(listOf("app/src/Screen.kt", outside.invariantSeparatorsPath), state.tabs.map { it.title })
    }

    @Test fun `파일 시스템 루트에서도 경로 구분자만 바꾼다`() {
        val root = File(".").toPath().toAbsolutePath().root.toFile()
        val file = File(root, "src/A\\B.kt").asSourceFile()
        val tab = TabView(file.id.location, file, ":app", active = true, stale = false)
        val current = status(tabs = listOf(tab))
        val state = build(current.copy(module = current.module.copy(repo = root.path)))
        assertEquals(root.path, state.header.repoLeaf)
        assertEquals("", state.header.repoPrefix)
        assertEquals(if (File.separatorChar == '/') "src/A\\B.kt" else "src/A/B.kt", state.tabs.single().title)
    }

    @Test fun `보드 화면 — 함수마다 묶음 하나, 이름표는 name= 만`() {
        val state = build(status(board = board(
            card(0, "A", params = mapOf("name" to "Light")), card(1, "A", params = mapOf("name" to "Dark", "fontScale" to "1.5")),
            card(2, "B"), card(3, "C", paramIndex = 1, paramCount = 3), card(4, "C", params = mapOf("name" to "x"), paramIndex = 2, paramCount = 3),
        )))
        assertEquals(BrowserState.Screen.BOARD, state.screen)
        assertEquals(7, state.version)
        val groups = state.board!!.groups
        assertEquals(listOf("A", "B", "C"), groups.map { it.name })
        assertEquals(listOf(listOf("Light", "Dark"), listOf(""), listOf("#1", "x · #2")), groups.map { group -> group.cards.map { it.label } })
        assertEquals("fontScale=1.5", groups[0].cards[1].args)
        assertEquals("5 previews · Screen.kt", state.boardNote?.text)
        assertNull(state.focus)
        assertNull(state.error?.text)
    }

    @Test fun `파라미터 카드 — 값 이름이 있으면 그 이름, 없으면 #n`() {
        val groups = build(status(board = board(
            card(0, "Drink", paramIndex = 0, paramCount = 3, paramLabel = "FRUIT_TEA"), card(1, "Drink", paramIndex = 1, paramCount = 3),
            card(2, "Drink", params = mapOf("name" to "dark"), paramIndex = 2, paramCount = 3, paramLabel = "YOGURT"),
        ))).board!!.groups
        assertEquals(listOf("FRUIT_TEA", "#1", "dark · YOGURT"), groups.single().cards.map { it.label })
        val focus = build(status(board = board(card(0, "Drink", paramIndex = 0, paramCount = 3, paramLabel = "FRUIT_TEA")), interactive = true)).focus!!
        assertEquals("Drink · FRUIT_TEA", focus.fn)
    }

    @Test fun `같은 이름도 떨어져 오면 다른 묶음이다 — 경계는 이름이 바뀌는 자리`() {
        val groups = build(status(board = board(card(0, "A"), card(1, "B"), card(2, "A")))).board!!.groups
        assertEquals(listOf("A", "B", "A"), groups.map { it.name })
    }

    @Test fun `실패한 렌더의 0 크기는 모르는 크기다 — 0×0dp 칸을 만들지 않는다`() {
        val failed = build(status(board = board(
            card(0, "A", ok = false, drawn = false, failure = FailureKind.EXCEPTION, width = 0, height = 0),
        ))).board!!.groups.single().cards.single()
        assertEquals(emptyList<CardSpec>(), failed.specs)
        assertNull(failed.widthDp)
    }

    @Test fun `카드 — 옛 세대면 stale, 실패면 종류와 메시지`() {
        val state = build(status(board = board(
            card(0, "A", drawn = true, stale = true),
            card(1, "B", ok = false, failure = FailureKind.DI, message = "Hilt 필요\n둘째 줄"),
            card(2, "C", rendered = false),
        )))
        val (first, second, third) = state.board!!.groups.flatMap { it.cards }
        assertEquals("/A.png?t=5", first.imageUrl)
        assertTrue(first.stale)
        assertEquals("Needs dependency injection\nHilt 필요\n둘째 줄", second.failure?.text)
        assertEquals(1, state.board!!.groups[1].failed)
        assertNull(third.failure?.text); assertFalse(third.stale)
    }

    @Test fun `첫 쓰기까지는 기다리고 쓰기에 실패하면 그림 없이도 준비를 끝내고 원인을 보낸다`() {
        val opened = Board.open(File("A.kt").asSourceFile(), listOf(spec("A")), 0)
        val write = CardWrite(1, opened.gen)
        val writing = opened.begin(0, write)
        for (pending in listOf(opened, writing)) {
            val state = build(status(board = pending.view()))
            assertTrue(state.busy)
            assertEquals("0/1", state.boardNote?.text)
            val card = state.board!!.groups.single().cards.single().toJson()
            assertEquals(false, card["rendered"])
            assertEquals(false, card["stale"])
            assertTrue("ok" in card && card["ok"] == null)
            assertNull(card["failure"])
        }
        val failed = writing.end(0, write, CardResult.WriteFailed(0, Verbatim("disk full")))
        val assessment = RenderPolicy.board(failed.view().cards, emptyMap())
        assertEquals(RenderFact.NO, assessment.cards.getValue(0).rendered)
        val state = build(status(board = failed.view()))
        assertFalse(state.busy)
        val group = state.board!!.groups.single()
        assertEquals(1, group.failed)
        val card = group.cards.single()
        assertEquals(true, card.toJson()["rendered"])
        assertEquals(false, card.toJson()["ok"])
        assertFalse(card.stale)
        assertNull(card.imageUrl)
        assertTrue(card.failure!!.text.contains("disk full"))
        val next = build(status(board = failed.advance().view()))
        assertTrue(next.busy)
        assertEquals("0/1", next.boardNote?.text)
        assertEquals(true, next.board!!.groups.single().cards.single().toJson()["stale"])
    }

    @Test fun `이번 실패는 세고 이전 그림은 새 쓰기가 끝나야 센다 — 저장 반영 여부는 준비와 별개다`() {
        val preview = spec("A")
        val image = out(preview, true).copy(image = RenderArtifact("/o/A.png", "A.png"))
        fun drawn(revision: Long) = CardResult.Drawn(0, Shot(image, null, 10, "viewer", revision))
        val next = Board.open(File("A.kt").asSourceFile(), listOf(preview, spec("B")), 1).record(0, 0, drawn(1)).advance()
        val write = CardWrite(2, next.gen)
        val writing = next.record(1, next.gen, CardResult.WriteFailed(1, Verbatim("disk full"))).begin(0, write)
        val state = build(status(board = writing.view()))
        assertTrue(state.busy)
        assertEquals("1/2", state.boardNote?.text)
        val previous = state.board!!.groups.first().cards.single()
        assertTrue(previous.stale)
        assertEquals(true, previous.toJson()["rendered"])
        assertEquals(true, previous.toJson()["ok"])
        assertEquals("/A.png?t=1", previous.imageUrl)

        val done = writing.end(0, write, drawn(2)).view()
        val stale = mapOf("resources" to StaleReason(emptyList(), "resources", "rebuild", "now").copy(missesSave = true))
        val assessment = RenderPolicy.board(done.cards, stale)
        assertEquals(RenderFact.YES, assessment.cards.getValue(0).rendered)
        assertEquals(RenderFact.UNKNOWN, assessment.cards.getValue(0).fresh)
        val ready = build(status(board = done, stale = stale))
        assertFalse(ready.busy)
        val updated = ready.board!!.groups.first().cards.single()
        assertEquals(true, updated.renderSucceeded)
        assertFalse(updated.stale)
        assertEquals("/A.png?t=2", updated.imageUrl)
    }

    @Test fun `인터랙티브 — 보드의 포커스 장이 한 장 화면이 되고, 들어가는 중에는 스트림 주소를 내지 않는다`() {
        val st = status(board = board(card(0, "A"), card(1, "B"), focus = 1), interactive = true, focusAttachedAt = 22)
        val state = build(st)
        assertEquals(BrowserState.Screen.FOCUS, state.screen)
        assertEquals(FocusScreen("B", interactive = true, imageUrl = "/B-0.png?t=11", treeUrl = "/B-0.viewinfo.json?t=11", streamUrl = "/stream?t=22",
            pxPerDp = 420.0 / 160, name = null, fn = "B"), state.focus)
        assertNull(build(st.copy(focusAttachedAt = null)).focus!!.streamUrl)
        val withLive = BrowserStates.build(st, side.copy(liveSize = 630 to 420), 1L)
        assertEquals(630, withLive.focus!!.liveWidth)
        assertEquals(420, withLive.focus.liveHeight)
        val unattached = BrowserStates.build(st.copy(focusAttachedAt = null), side.copy(liveSize = 630 to 420), 1L)
        assertNull(unattached.focus!!.liveWidth)
        assertNull(unattached.focus.liveHeight)
    }

    @Test fun `미리 그린 칸 — 원래 크기도 뷰어 열쇠와 dp를 싣는다`() {
        fun posture(id: String, params: Map<String, String>, widthDp: Int, heightDp: Int) =
            Shot(RenderOutput(true, PreviewSpec("com.x.B", "B@$id", params, null, 0), RenderArtifact("/o/B@$id-0.png", "B@$id-0.png"), null, widthDp, heightDp, 10, 20, "", null, null, freshLoader = false), null, 0, "posture", 7)
        val st = status(board = board(card(0, "A"), card(1, "B"), focus = 1), interactive = true, focusAttachedAt = 22).copy(
            postures = mapOf(
                ScreenSize.Original to posture("original", emptyMap(), 1050, 2100),
                ScreenSize.Dp(320, 640) to posture("320x640", mapOf("widthDp" to "320", "heightDp" to "640"), 840, 1680),
            ),
        )
        val json = build(st).toJson()["focus"] as Map<*, *>
        val sizes = (json["postures"] as List<*>).map { (it as Map<*, *>)["size"] }
        assertEquals(mapOf("kind" to "original", "key" to "original", "widthDp" to 400.0, "heightDp" to 800.0), sizes[0])
        assertEquals(mapOf("kind" to "dp", "key" to "320x640", "widthDp" to 320, "heightDp" to 640), sizes[1])
    }

    @Test fun `한 장의 밀도는 포커스 카드의 기기에서 — 이름 붙은 기기는 모른다`() {
        val dpi = status(board = board(card(0, "A"), card(1, "B", params = mapOf("device" to "spec:width=1280dp,height=800dp,dpi=240")), focus = 1), interactive = true)
        assertEquals(1.5, build(dpi).focus!!.pxPerDp)
        val named = status(board = board(card(0, "A", params = mapOf("device" to "id:pixel_5"))), interactive = true)
        assertNull(build(named).focus!!.pxPerDp)
    }

    @Test fun `빈 화면 — 오류가 아니고 지난 렌더의 알약 재료를 싣지 않는다`() {
        val last = ShowResult(Shot(out(spec("A"), ok = false, failure = FailureKind.TIMEOUT), compile(80), 1200, "agent", 1), emptyMap())
        val stale = mapOf("compile" to StaleReason(emptyList(), "컴파일이 실패했다", "고친다", "t"))
        val state = build(status(last = last, stale = stale, by = "agent", at = "2026-10-04T01:02:03Z"))
        assertEquals(BrowserState.Screen.EMPTY, state.screen)
        assertNull(state.error?.text)
        assertNull(BrowserState.EMPTY.error?.text)
        assertNull(state.boardNote?.text)
        assertEquals(emptyList<TimingPart>(), state.timing.plain())
        assertEquals(emptyList<StaleRow>(), state.stale)
        assertNull(state.who?.text)
        assertFalse(state.busy)
    }

    @Test fun `빈 탭 — 그 파일의 까닭을 한 줄로 싣는다`() {
        val file = java.io.File("/r/wt-a/app/src/main/kotlin/MainActivity.kt")
        fun tab(why: Vacancy) = TabView(file.path, file.asSourceFile(":app"), ":app", active = true, stale = false, vacant = why)
        val state = build(status(tabs = listOf(tab(Vacancy.NO_PREVIEWS)), by = "agent", at = "2026-10-04T01:02:03Z"))
        assertEquals(BrowserState.Screen.VACANT, state.screen)
        assertEquals("MainActivity.kt has no @Preview", state.vacant?.text)
        assertEquals("MainActivity.kt", state.header.title)
        assertNull(state.who?.text)
        assertEquals("MainActivity.kt was deleted", build(status(tabs = listOf(tab(Vacancy.DELETED)))).vacant?.text)
        assertNull(build(status()).vacant?.text)
    }

    @Test fun `머리말 — 워크트리를 가르게 탭 제목에 저장소 끝을 앞세운다`() {
        val header = build(status(board = board(card(0, "A")))).header
        assertEquals(Header("Screen.kt", "wt-a · Screen.kt", "/r/", "wt-a", "app", "debug", "/r/wt-a"), header)
    }

    @Test fun `진행 문장이 실패 한 줄보다, 실패 한 줄이 장 수보다 앞선다`() {
        val st = status(board = board(card(0, "A")))
        val failed = ShowResult(Shot(out(spec("A"), ok = false, failure = FailureKind.TIMEOUT, message = "느리다\n둘째"), null, 100, "agent", 1), emptyMap())
        assertEquals("Rendering…", build(st.copy(work = rendering(), lastShown = failed)).boardNote?.text)
        assertTrue(build(st.copy(work = rendering())).busy)
        assertEquals("Render timed out — 느리다", build(st.copy(lastShown = failed)).boardNote?.text)
        assertEquals("Compile failed — 첫 줄", BrowserStates.failNote("COMPILE", Verbatim("첫 줄\n둘째")).text)
        assertEquals("NEW — ", BrowserStates.failNote("NEW", null).text)
    }

    @Test fun `누가 언제 — 시각은 주어진 시간대로 읽는다`() {
        val st = status(board = board(card(0, "A"), card(1, "B")))
        val state = build(st.copy(shownBy = "agent", shownAt = "2026-10-04T01:02:03Z"), zone = ZoneOffset.UTC)
        assertEquals("agent · 01:02:03 · 2 previews", state.who?.text)
        assertNull(build(st).who?.text)
    }

    @Test fun `낡음 — 파일 이름만 모으고 비어 있는 문장은 뺀다`() {
        val state = build(status(board = board(card(0, "A")), stale = mapOf(
            "build" to StaleReason(listOf("/r/a/X.kt", "/r/b/X.kt", "/r/Y.kt").map { File(it).path }, "밖에서 빌드됐다", "", "t"),
            "compile" to StaleReason(emptyList(), "컴파일 실패", "고친다", "t", message = "e: 오류"),
        )))
        assertEquals(listOf("밖에서 빌드됐다" to "X.kt, Y.kt", "컴파일 실패" to "e: 오류 · 고친다"),
            state.stale.map { reason -> reason.head.text to reason.why.joinToString(" · ") { it.text } })
    }

    @Test fun `한 장 화면의 실패와 걸린 시간 — 저장의 첫 장이 1초를 넘으면 표시한다`() {
        val failed = ShowResult(Shot(out(spec("A"), ok = false, failure = FailureKind.TIMEOUT, message = "느리다"), compile(80), 1200, "agent", 1), emptyMap())
        val state = build(status(board = board(card(0, "A")), interactive = true, last = failed))
        assertEquals("Render timed out\n느리다", state.error?.text)
        assertEquals(listOf(TimingPart("Compile", 80, false), TimingPart("Task", 10, false), TimingPart("Render", 20, false),
            TimingPart("First", 1200, true, "1.2s", head = true)), state.timing.plain())
        assertNull(build(status(board = board(card(0, "B")), interactive = true, last = failed)).error?.text)

        val cf = ReloadResult.CompileFailed(spec("A"), compile(90, ok = false, messages = "e: x"), emptyMap(), totalMs = 300, by = "watch", timing = null)
        val notCompiled = build(status(board = board(card(0, "A")), interactive = true, last = cf))
        assertEquals("Compile failed\ne: x", notCompiled.error?.text)
        assertEquals(listOf(TimingPart("Compile", 90, false), TimingPart("Total", 300, false, head = true)), notCompiled.timing.plain())
        assertTrue(build(status(board = board(card(0, "A")), interactive = true, last = cf.copy(totalMs = 1500))).timing.plain().last().over)
        assertEquals(TimingPart("Total · large file, 700 lines", 1500, false, "1.5s", head = true),
            build(status(board = board(card(0, "A")), interactive = true, last = cf.copy(totalMs = 1500, lines = 700))).timing.plain().last())
        assertTrue(build(status(board = board(card(0, "A")), interactive = true, last = cf.copy(totalMs = 2100, lines = 700))).timing.plain().last().over)
        val watched = build(status(board = board(card(0, "A")), interactive = true, last = cf.copy(totalMs = 369, timing = SaveTiming(95, 5)))).timing.plain()
        assertEquals(listOf("Detect", "Wait", "Compile", "Total"), watched.map { it.label.text })
        assertEquals(TimingPart("Total", 469, false, head = true), watched.last())
        assertTrue(build(status(board = board(card(0, "A")), interactive = true, last = cf.copy(totalMs = 950, timing = SaveTiming(95, 0)))).timing.plain().last().over)
    }

    @Test fun `보드가 다 찰 때까지 바쁘고 알약은 채운 장 수를 말한다`() {
        val filling = status(board = board(card(0, "A"), card(1, "B", stale = true), card(2, "C", rendered = false)))
        val state = build(filling)
        assertTrue(state.busy)
        assertEquals("1/3", state.boardNote?.text)
        val done = build(status(board = board(card(0, "A"), card(1, "B", ok = false, failure = FailureKind.DI))))
        assertFalse(done.busy)
        assertEquals("2 previews · Screen.kt", done.boardNote?.text)
        assertEquals("1/3", build(filling.copy(work = rendering())).boardNote?.text)
        assertEquals("Compiling… X.kt", build(filling.copy(work = Work.Compiling(listOf(File("X.kt").asSourceFile()), "agent"))).boardNote?.text)
    }

    @Test fun `인터랙티브 중에는 덜 찬 보드로 바쁘지 않다`() {
        val st = status(board = board(card(0, "A"), card(1, "B", stale = true)), interactive = true)
        assertFalse(build(st).busy)
    }

    @Test fun `저장의 첫 장은 저장 → 화면이고 보드 시간은 3초를 넘으면 표시한다`() {
        val save = ShowResult(Shot(out(spec("A"), ok = true), compile(480), 600, "watch", 1), emptyMap(), timing = SaveTiming(113, 0), saveToScreenMs = 713, startedAtMs = SINCE)
        val st = status(board = board(card(0, "A")), last = save)
        val state = build(st.copy(boardFill = fill(25, 3060)))
        assertEquals(listOf("Detect", "Compile", "Task", "Render", "First", "Board of 25"), state.timing.plain().map { it.label.text })
        val head = state.timing.plain().single { it.head }
        assertEquals("713ms", head.text)
        assertFalse(head.over)
        assertEquals(TimingPart("Board of 25", 3060, true, "3.06s"), state.timing.plain().last())
        assertFalse(build(st.copy(boardFill = fill(25, 2900))).timing.plain().any { it.over })
        assertEquals("Wait", build(shownAs(st, save.copy(timing = SaveTiming(100, 40)))).timing.plain()[1].label.text)
        assertTrue(build(st.copy(boardFill = BoardFill(SINCE + 1, 2900, 25))).timing.plain().none { it.label.text == "Board of 25" })
    }

    @Test fun `저장의 첫 장 기준은 640줄에서 갈리고 큰 파일이면 첫 장 줄이 알린다`() {
        val save = ShowResult(Shot(out(spec("A"), ok = true), compile(900), 1400, "watch", 1), emptyMap(), saveToScreenMs = 1500)
        val st = status(board = board(card(0, "A")), last = save)
        fun head(shown: ShowResult) = build(shownAs(st, shown)).timing.plain().single { it.head }
        assertEquals(TimingPart("First", 1500, true, "1.5s", head = true), head(save.copy(lines = 640)))
        assertEquals(TimingPart("First · large file, 641 lines", 1500, false, "1.5s", head = true), head(save.copy(lines = 641)))
        assertTrue(head(save.copy(saveToScreenMs = 2100, lines = 1801)).over)
    }

    @Test fun `리터럴 저장은 큰 파일이어도 1초 기준이고 알리지 않는다`() {
        val literal = CompileResult(true, CompileResult.LITERALS, "", 5, emptyList())
        val save = ShowResult(Shot(out(spec("A"), ok = true), literal, 1400, "watch", 1), emptyMap(), saveToScreenMs = 1500, lines = 946)
        val head = build(shownAs(status(board = board(card(0, "A")), last = save), save)).timing.plain().single { it.head }
        assertEquals(TimingPart("First", 1500, true, "1.5s", head = true), head)
    }

    @Test fun `열기 · 탭 옮기기의 첫 장은 1초, 보드는 3초`() {
        val open = ShowResult(Shot(out(spec("A"), ok = true), null, 1100, "viewer", 1), emptyMap(), startedAtMs = SINCE)
        val state = build(status(board = board(card(0, "A")), last = open, fill = fill(3, 2900)))
        assertEquals(TimingPart("First", 1100, true, "1.1s", head = true), state.timing.plain().single { it.head })
        assertFalse(state.timing.plain().last().over)
    }

    @Test fun `콜드는 5초가 기준이고 그 보드에는 기준이 없다`() {
        val open = ShowResult(Shot(out(spec("A"), ok = true), null, 2266, "agent", 1), emptyMap(), startedAtMs = SINCE)
        val st = status(board = board(card(0, "A")), last = open)
        val state = build(shownAs(st, open.copy(coldMs = 3400)).copy(boardFill = fill(25, 4100)))
        assertEquals(TimingPart("Cold", 3400, false, "3.4s", head = true), state.timing.plain().single { it.head })
        assertTrue(state.timing.plain().none { it.label.text == "First" })
        assertFalse(state.timing.plain().any { it.over })
        assertTrue(build(shownAs(st, open.copy(coldMs = 5200))).timing.plain().single { it.head }.over)
    }

    @Test fun `시간 글자 — 1초 아래는 ms, 위는 초`() {
        fun text(ms: Long) = build(status(board = board(card(0, "A")), interactive = true, last = ShowResult(Shot(out(spec("A"), ok = true), null, ms, "agent", 1), emptyMap())))
            .timing.plain().single { it.head }.text
        assertEquals(listOf("999ms", "1s", "1.05s", "3.06s", "12.5s"), listOf(999L, 1000L, 1050L, 3060L, 12500L).map(::text))
        assertEquals(listOf("1.01s", "1.01s", "1.02s", "2.01s", "3.01s"), listOf(1001L, 1004L, 1011L, 2001L, 3005L).map(::text))
    }

    @Test fun `새 일이 첫 장을 내기 전에는 시간 줄을 싣지 않는다`() {
        val open = ShowResult(Shot(out(spec("A"), ok = true), null, 300, "viewer", 1), emptyMap(), startedAtMs = SINCE, coldMs = 2160)
        val done = status(board = board(card(0, "A"), card(1, "B")), last = open, fill = fill(15, 2700))
        assertEquals(listOf("Task", "Render", "Cold", "Board of 15"), build(done).timing.plain().map { it.label.text })
        val compiling = build(done.copy(work = Work.Compiling(listOf(File("A.kt").asSourceFile()), "agent")))
        assertTrue(compiling.busy)
        assertEquals(emptyList<TimingPart>(), compiling.timing.plain())
        val opened = build(status(board = board(card(0, "X", rendered = false), card(1, "Y", rendered = false)), last = open, fill = fill(15, 2700)))
        assertEquals("0/2", opened.boardNote?.text)
        assertEquals(emptyList<TimingPart>(), opened.timing.plain())
        val first = build(status(board = board(card(0, "X"), card(1, "Y", rendered = false)), last = open))
        assertEquals("1/2", first.boardNote?.text)
        assertEquals(listOf("Task", "Render", "Cold"), first.timing.plain().map { it.label.text })
    }

    @Test fun `정착 뒤에도 직전 시간이 남고 계측은 조작 중에만 싣는다`() {
        val shown = ShowResult(Shot(out(spec("B"), ok = true), null, 400, "viewer", 1), emptyMap())
        val stats = mapOf<String, Any?>("frames" to 42, "tickMs" to 310)
        val settled = Settled(Shot(out(spec("B"), ok = true), null, 90, "interactive", 12), emptyMap(), stats)
        val focus = status(board = board(card(0, "A"), card(1, "B"), focus = 1), interactive = true, last = settled, shown = shown)
        val state = build(focus)
        assertEquals("400ms", state.timing.plain().single { it.head }.text)
        assertEquals("/B-0.png?t=12", state.focus?.imageUrl)
        assertEquals("/B-0.viewinfo.json?t=12", state.focus?.treeUrl)
        val newer = shown.copy(shot = shown.shot.copy(artifactRevision = 13))
        assertEquals("/B-0.png?t=13", build(focus.copy(lastShown = newer)).focus?.imageUrl)
        assertEquals("/B-0.png?t=13", build(focus.copy(last = newer)).focus?.imageUrl)
        assertEquals("Settled · frames 42 · tick 310ms", state.settle?.text)
        assertNull(build(focus.copy(interactive = false)).settle?.text)
        assertEquals(emptyList<TimingPart>(), build(focus.copy(lastShown = null)).timing.plain())
    }

    @Test fun `작업 공간 제목 — 위 name=, 아래 함수 이름과 제공자 번호`() {
        val st = status(board = board(card(0, "A"), card(1, "ForYouScreen", params = mapOf("name" to "foldable"), paramIndex = 2, paramCount = 3), focus = 1), interactive = true)
        val focus = build(st).focus!!
        assertEquals("foldable", focus.name)
        assertEquals("ForYouScreen · #2", focus.fn)
        val plain = build(status(board = board(card(0, "A")), interactive = true)).focus!!
        assertNull(plain.name)
        assertEquals("A", plain.fn)
    }

    @Test fun `빌드 산출물 갱신 중에는 마지막 성공 보드와 대기 표시를 함께 보인다`() {
        val pending = StaleReason(emptyList(), "갱신 중", "기다린다", "now", pending = true)
        val state = build(status(board = board(card(0, "A")), stale = mapOf("build" to pending)))
        assertTrue(state.busy)
        assertEquals("Updating build outputs…", state.boardNote?.text)
        assertTrue(state.buildPending)
        assertEquals(true, state.toJson()["buildPending"])
        assertTrue(state.stale.isEmpty())
        assertNull(state.board!!.groups.single().cards.single().failure?.text)
        val recovered = build(status(board = board(card(0, "A"))))
        assertFalse(recovered.buildPending)
        assertEquals(state.board, recovered.board)
    }

    @Test fun `빌드 대기 표시가 실제 소스 컴파일 실패를 덮지 않는다`() {
        val pending = StaleReason(emptyList(), "갱신 중", "기다린다", "now", pending = true)
        val failed = ReloadResult.CompileFailed(spec("A"), compile(10, ok = false, messages = "syntax error"), emptyMap(), 10, "test", null)
        val state = build(status(board = board(card(0, "A")), stale = mapOf("build" to pending), last = failed))
        assertTrue(state.boardNote!!.text.contains("Compil"))
    }

    @Test fun `실패 글은 인자를 모두 합쳐 한도에서 자르고 숫자 인자는 숫자로 둔다`() {
        val long = lines(phrase("linkage.persisted", "member" to "m".repeat(1000), "names" to "n".repeat(1000)), "x".repeat(3000))
        val failed = ShowResult(Shot(RenderOutput(false, spec("A"), null, null, 0, 0, 10, 20, "", FailureKind.LINKAGE, long, freshLoader = false),
            null, 100, "agent", 1), emptyMap())
        val error = build(status(board = board(card(0, "A")), interactive = true, last = failed)).error!!
        assertTrue(error.text.length < 1600 + 200, "${error.text.length}")
        val timedOut = ShowResult(Shot(RenderOutput(false, spec("A"), null, null, 0, 0, 10, 20, "", FailureKind.TIMEOUT,
            phrase("render.timedOut", "sec" to 30), freshLoader = false), null, 100, "agent", 1), emptyMap())
        val json = build(status(board = board(card(0, "A")), interactive = true, last = timedOut)).error!!.toJson() as Map<*, *>
        val message = (json["a"] as Map<*, *>)["message"] as Map<*, *>
        assertEquals(30, (message["a"] as Map<*, *>)["sec"])
    }

    private fun spec(id: String) = PreviewSpec("com.x.$id", id, emptyMap(), null, 0)

    private fun card(
        index: Int, name: String, params: Map<String, String> = emptyMap(), paramIndex: Int = 0, paramCount: Int = 1, paramLabel: String? = null,
        rendered: Boolean = true, drawn: Boolean = rendered, ok: Boolean? = if (rendered) drawn else null, stale: Boolean = false,
        failure: FailureKind? = null, message: String? = null, width: Int = 100, height: Int = 200,
    ) = CardView(
        index, previewId = name, fqn = "com.x.$name", name = name, params = params, gen = 0, stale = stale, rendered = rendered,
        paramIndex = paramIndex, paramCount = paramCount, paramLabel = paramLabel, ok = ok, failure = failure, message = message?.let(::Verbatim),
        width = width.takeIf { rendered }, height = height.takeIf { rendered }, artifactRevision = 5,
        image = if (drawn) RenderArtifact("/o/$name.png", "$name.png") else null, tree = null, taskMs = 10, renderMs = 20, phases = null,
    )

    private fun board(vararg cards: CardView, focus: Int = 0) = BoardView(File("/r/wt-a/Screen.kt").asSourceFile(), focus, 0, cards.toList(), emptyList())

    private fun out(preview: PreviewSpec, ok: Boolean, failure: FailureKind? = null, message: String? = null) =
        RenderOutput(ok, preview, null, null, 0, 0, 10, 20, "", failure, message?.let(::Verbatim), freshLoader = false)

    private fun compile(ms: Long, ok: Boolean = true, messages: String = "") = CompileResult(ok, "", messages, ms, emptyList())

    private fun status(
        board: BoardView? = null, preview: PreviewSpec? = null, interactive: Boolean = false,
        stale: Map<String, StaleReason> = emptyMap(), last: LastResult? = null, tabs: List<TabView> = emptyList(),
        focusAttachedAt: Long? = null, shown: LastResult? = last.takeUnless { it is Settled }, fill: BoardFill? = null,
        by: String = "", at: String = "",
    ) = Status(
        module = ModuleInfo("/r/wt-a", ":app", "debug", "app", null, null),
        preview = preview, shownBy = by, shownAt = at, board = board, interactive = interactive, reloadPending = false,
        selection = null, tabs = tabs, renderModules = emptyList(), stale = stale, last = last,
        engine = EngineStats(false, 0, 0, 0, "", "", 0, 0, null, 0, 0), watch = null, lastRenderMs = 0, focusAttachedAt = focusAttachedAt,
        lastShown = shown, boardFill = fill,
    )

    private fun shownAs(current: Status, result: LastResult) = current.copy(last = result, lastShown = result)

    private fun rendering() = Work.Rendering(spec("A"), "agent")

    private fun fill(cards: Int, ms: Long) = BoardFill(SINCE, ms, cards)

    private companion object { const val SINCE = 100L }

    private fun List<TimingPart>.plain() = map { it.copy(label = Verbatim(it.label.text)) }

    @Suppress("FunctionName")
    private fun TimingPart(label: String, ms: Long, over: Boolean, text: String = "${ms}ms", head: Boolean = false) =
        TimingPart(Verbatim(label), ms, over, text, head)

    @Suppress("FunctionName")
    private fun StaleReason(files: List<String>, what: String, remedy: String, since: String, message: String? = null, pending: Boolean = false) =
        StaleReason(files, Verbatim(what), Verbatim(remedy), since, message?.let(::Verbatim), pending)
}
