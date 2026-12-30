package prevue.application.service

import app.cash.turbine.test
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.Cover
import prevue.domain.model.Coverer
import prevue.domain.model.LazyItem
import prevue.domain.model.LazyList
import prevue.domain.model.ListItem
import prevue.domain.model.ListState
import prevue.domain.model.LiveTree
import prevue.domain.model.Popup
import prevue.domain.model.SemanticNode
import prevue.domain.model.Semantics
import prevue.domain.model.ViewNode
import prevue.server.fake.Fixture
import prevue.server.fake.awaitBoardFilled
import prevue.domain.model.Container
import prevue.domain.model.ActionOutcome
import prevue.domain.model.InputDelivery
import prevue.domain.model.Miss
import prevue.domain.model.ScrollResult
import prevue.domain.model.TextEntry
import prevue.domain.model.TouchResult
import prevue.domain.model.WorkspaceEvent
import prevue.domain.model.RenderFact.NO
import prevue.domain.model.RenderFact.UNKNOWN
import prevue.domain.model.RenderFact.YES
import prevue.domain.model.RenderState
import prevue.domain.policy.ActionPolicy
import prevue.domain.policy.Scrolling
import prevue.server.fake.TestGraph

class AgentActionsTest {
    private val fx = Fixture()

    @AfterEach fun tearDown() = fx.close()

    private fun opened(): TestGraph = fx.graph().also {
        runBlocking { it.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        it.workspace.awaitBoardFilled()
        runBlocking { it.boards.focus(0, by = "test") }
    }

    private fun node(name: String, line: Int, top: Int, height: Int = 100) = ViewNode(name, "Card.kt", line, 0, top, 200, top + height)

    private fun scrollable(nodes: List<ViewNode>, late: ViewNode? = null, at: Int = Int.MAX_VALUE, end: Int = Int.MAX_VALUE) {
        var offset = 0
        fun redraw() {
            val shown = nodes + listOfNotNull(late?.takeIf { offset >= at })
            fx.renderer.liveTree = LiveTree(1000, 2000, shown.map { it.copy(top = it.top - offset, bottom = it.bottom - offset) })
        }
        fx.renderer.onScroll = { _, dy -> offset = (offset + dy.toInt()).coerceIn(0, end); redraw() }
        redraw()
    }

    @Test fun `touch at 은 그 노드의 가운데를 누른다`() {
        val uc = opened()
        scrollable(listOf(node("Button", 10, 300)))
        val touched = runBlocking { uc.live.touchAt("src/Card.kt:10", "tap", "test", settle = true) }
        assertTrue(touched is TouchResult.Settled, "$touched")
        assertEquals(listOf(Triple("tap", 100, 350)), fx.renderer.touches)
        assertEquals("Card.kt:10", (touched as TouchResult.Settled).aim!!.at)
    }

    @Test fun `여럿이면 누르지 않고 고르게 하고 번호로 누른다`() {
        val uc = opened()
        scrollable(listOf(node("Row", 10, 900), node("Row", 10, 100)))
        val touched = runBlocking { uc.live.touchAt("Card.kt:10", "tap", "test", settle = true) }
        assertEquals(listOf(100, 900), ((touched as TouchResult.Missed).miss as Miss.Choose).candidates.map { it.node.top })
        assertTrue(fx.renderer.touches.isEmpty())
        runBlocking { uc.live.touchAt("Card.kt:10#2", "long", "test", settle = true) }
        assertEquals(listOf(Triple("long", 100, 950)), fx.renderer.touches)
    }

    @Test fun `화면 밖이면 누르지 않는다`() {
        val uc = opened()
        scrollable(listOf(node("Button", 10, 2500)))
        val touched = runBlocking { uc.live.touchAt("Card.kt:10", "tap", "test", settle = true) }
        assertTrue((touched as TouchResult.Missed).miss is Miss.OffScreen)
        assertTrue(fx.renderer.touches.isEmpty())
        assertTrue((runBlocking { uc.live.touchAt("Card.kt:99", "tap", "test", settle = true) } as TouchResult.Missed).miss is Miss.Missing)
    }

    @Test fun `thumb 좌표는 지금 화면 폭으로 원본 좌표로 바꿔 누르고 누른 자리를 싣는다`() {
        val uc = opened()
        scrollable(listOf(node("Button", 10, 300)))
        fx.renderer.lookWidth = 960
        val pressed = runBlocking { uc.live.touch("tap", 100, 51, "test", settle = true, thumb = true) }
        assertEquals(Triple("tap", 200, 102), fx.renderer.touches.last())
        assertEquals(listOf(200, 102), (pressed as TouchResult.Settled).point)
        runBlocking { uc.live.touch("tap", 100, 51, "test", settle = true) }
        assertEquals(Triple("tap", 100, 51), fx.renderer.touches.last(), "thumb 이 아니면 그대로 누른다")
    }

    @Test fun `render at 뒤 새로 연 세션에서도 thumb 좌표를 바꿔 누른다`() {
        val uc = opened()
        scrollable(listOf(node("Button", 10, 300)))
        fx.renderer.lookWidth = 960
        runBlocking { uc.live.renderAt(300, "test") }
        runBlocking { uc.live.touch("tap", 100, 51, "test", settle = true, thumb = true) }
        assertEquals(Triple("tap", 200, 102), fx.renderer.touches.last())
    }

    private fun covered(cover: Cover) = opened().also {
        scrollable(listOf(node("Chip", 10, 300), ours("AddBar", 20, 280, height = 200), ours("Button", 21, 300)))
        fx.renderer.cover = cover
    }

    private fun ours(name: String, line: Int, top: Int, height: Int = 100) = node(name, line, top, height).copy(file = fx.file.name)

    @Test fun `덮인 노드면 누르지 않고 덮은 요소를 알린다`() {
        val uc = covered(Cover.By(listOf(ours("AddBar", 20, 280, height = 200), ours("Button", 21, 300), ViewNode("Surface", "Surface.kt", 9, 0, 300, 200, 400))))
        for (type in listOf("tap", "long", "press")) {
            val touched = runBlocking { uc.live.touchAt("Card.kt:10", type, "test", settle = true) }
            assertEquals(TouchResult.Missed(Miss.Covered("Card.kt:10", Coverer("${fx.file.name}:21", "Button", listOf(0, 300, 200, 400)))), touched, type)
        }
        assertTrue(fx.renderer.touches.isEmpty())
    }

    @Test fun `덮은 요소가 프로젝트 코드에 없으면 코드 위치 없이 알린다`() {
        val uc = covered(Cover.By(listOf(ViewNode("Surface", "Surface.kt", 9, 0, 300, 200, 400))))
        val touched = runBlocking { uc.live.touchAt("Card.kt:10", "tap", "test", settle = true) }
        assertEquals(TouchResult.Missed(Miss.Covered("Card.kt:10", Coverer(null, "Surface", listOf(0, 300, 200, 400)))), touched)
    }

    @Test fun `덮은 프로젝트 코드가 팝업을 여는 호출이라 넓이가 없으면 코드 위치 없이 팝업의 상자로 알린다`() {
        val uc = covered(Cover.By(listOf(ours("AlertDialog", 21, 0, height = 0), ViewNode("", "", -1, 0, 300, 200, 400))))
        val touched = runBlocking { uc.live.touchAt("Card.kt:10", "tap", "test", settle = true) }
        assertEquals(TouchResult.Missed(Miss.Covered("Card.kt:10", Coverer(null, "AlertDialog", listOf(0, 300, 200, 400)))), touched)
    }

    @Test fun `덮인 자리에서도 끌기와 떼기는 보낸다`() {
        val uc = covered(Cover.By(listOf(node("Button", 21, 300))))
        for (type in listOf("drag", "release")) runBlocking { uc.live.touchAt("Card.kt:10", type, "test", settle = true) }
        assertEquals(listOf("drag", "release"), fx.renderer.touches.map { it.first })
    }

    @Test fun `덮였는지 모르면 누르고 warnings 에 이유를 싣는다`() {
        val uc = covered(Cover.Unknown("히트 테스트가 없다"))
        val touched = runBlocking { uc.live.touchAt("Card.kt:10", "tap", "test", settle = true) } as TouchResult.Settled
        assertEquals(listOf(Triple("tap", 100, 350)), fx.renderer.touches)
        assertTrue(touched.result.shot.out.warnings.single().endsWith("히트 테스트가 없다"), "${touched.result.shot.out.warnings}")
    }

    @Test fun `정착 없는 touch 는 정착하지 않고 Touched 만 알린다`() {
        val uc = opened()
        scrollable(listOf(node("Button", 10, 300)))
        runBlocking {
            uc.workspace.events.filterIsInstance<WorkspaceEvent.Touched>().test {
                val sent = uc.live.touch("tap", 5, 6, "viewer", settle = false)
                assertEquals(TouchResult.Sent("tap", 5, 6, "viewer"), sent)
                val assessment = ActionPolicy.assess(sent)
                assertEquals(InputDelivery.SENT, assessment.delivery)
                assertTrue(assessment.ok)
                assertEquals(RenderState(UNKNOWN, UNKNOWN), assessment.render.overall)
                assertEquals(TouchResult.Sent("tap", 100, 350, "viewer"), uc.live.touchAt("Card.kt:10", "tap", "viewer", settle = false))
                assertEquals(WorkspaceEvent.Touched("tap", "viewer"), awaitItem())
                assertEquals(WorkspaceEvent.Touched("tap", "viewer"), awaitItem())
            }
        }
    }

    @Test fun `render at 뒤의 touch 는 새 세션을 열고 누른다`() {
        val uc = opened()
        scrollable(listOf(node("Button", 10, 300)))
        runBlocking { uc.live.renderAt(300, "test") }
        val opened = fx.renderer.opened.size
        runBlocking { uc.live.touch("tap", 5, 6, "test", settle = true) }
        assertEquals(opened + 1, fx.renderer.opened.size)
        runBlocking { uc.live.touchAt("Card.kt:10", "tap", "test", settle = true) }
        assertEquals(opened + 1, fx.renderer.opened.size, "열린 세션에서는 새로 열지 않는다")
    }

    @Test fun `지금 화면을 못 그렸으면 누르지 않고 그 실패를 돌려준다`() {
        val uc = opened()
        scrollable(listOf(node("Button", 10, 300)))
        fx.renderer.lookFails = "흔들리는 렌더"
        val touched = runBlocking { uc.live.touchAt("Card.kt:10", "tap", "test", settle = true) }
        assertEquals("흔들리는 렌더", ((touched as TouchResult.Settled).result.shot.out.message?.text))
        assertEquals(null, touched.aim)
        val assessment = ActionPolicy.assess(touched)
        assertEquals(InputDelivery.NOT_SENT, assessment.delivery)
        assertEquals(ActionOutcome.FAILED, assessment.action)
        assertEquals(RenderState(UNKNOWN, UNKNOWN), assessment.render.overall)
        assertTrue(fx.renderer.touches.isEmpty())
    }

    @Test fun `누른 뒤 그림이 실패해도 터치 전달은 성공이다`() {
        val uc = opened()
        fx.renderer.onTouch = { _, _, _ -> fx.renderer.lookFails = "그리기 실패" }
        val result = runBlocking { uc.live.touch("tap", 5, 6, "test", settle = true) }
        val assessment = ActionPolicy.assess(result)
        assertEquals(listOf(Triple("tap", 5, 6)), fx.renderer.touches)
        assertEquals(InputDelivery.SENT, assessment.delivery)
        assertEquals(ActionOutcome.SUCCEEDED, assessment.action)
        assertEquals(RenderState(NO, UNKNOWN), assessment.render.overall)
        assertEquals(false, assessment.ok)
    }

    @Test fun `필드가 없을 때와 입력한 뒤 그림이 실패했을 때를 구분한다`() {
        val uc = opened()
        fx.renderer.typeError = "no field"
        val missing = ActionPolicy.assess(runBlocking { uc.live.type("text", "test") })
        assertEquals(InputDelivery.NOT_SENT, missing.delivery)
        assertEquals(ActionOutcome.FAILED, missing.action)
        assertEquals(RenderState(UNKNOWN, UNKNOWN), missing.render.overall)
        fx.renderer.typeError = null
        fx.renderer.lookFails = "그리기 실패"
        val typed = ActionPolicy.assess(runBlocking { uc.live.type("text", "test") })
        assertEquals(InputDelivery.SENT, typed.delivery)
        assertEquals(ActionOutcome.SUCCEEDED, typed.action)
        assertEquals(RenderState(NO, UNKNOWN), typed.render.overall)
        assertEquals(false, typed.ok)
    }

    @Test fun `텍스트 입력을 거절하면 뒤에 정상 그림이 있어도 실패한다`() {
        val uc = opened()
        fx.renderer.textEntry = TextEntry.Commit.DECLINED
        val assessment = ActionPolicy.assess(runBlocking { uc.live.type("text", "test") })
        assertEquals(InputDelivery.NOT_SENT, assessment.delivery)
        assertEquals(ActionOutcome.FAILED, assessment.action)
        assertEquals(RenderState(YES, YES), assessment.render.overall)
        assertEquals(false, assessment.ok)
    }

    private fun wheeled(): Pair<Float, Float> = fx.renderer.scrolls.fold(0f to 0f) { (x, y), (_, _, dx, dy) -> (x + dx) to (y + dy) }

    @Test fun `scroll 은 그림 가운데에 한 화면의 0_8 을 조각으로 넣고 끝에 0 을 넣는다`() {
        val uc = opened()
        scrollable(listOf(node("Text", 5, 0), node("Button", 10, 2500)))
        val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
        assertTrue(scrolled.moved, "$scrolled")
        assertEquals(0f to 1600f, wheeled())
        assertTrue(fx.renderer.scrolls.dropLast(1).all { it[3] <= Scrolling.WHEEL && it[0] == 500f && it[1] == 1000f })
        assertEquals(listOf(500f, 1000f, 0f, 0f), fx.renderer.scrolls.last())
        assertEquals(Container(null, listOf(0, 0, 1000, 2000), "vertical"), scrolled.container)
    }

    @Test fun `앞에 뜬 창이 있으면 at 없이 그 창의 가운데를 굴린다`() {
        val uc = opened()
        scrollable(listOf(node("Text", 5, 0)))
        fx.renderer.popup = { _, _ -> Popup(1, listOf(100, 400, 500, 1400)) }
        val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
        assertEquals(0f to 800f, wheeled())
        assertEquals(listOf(300f, 900f, 0f, 0f), fx.renderer.scrolls.last())
        assertEquals(Container(null, listOf(100, 400, 500, 1400), "vertical"), scrolled.container)
    }

    @Test fun `at 으로 겨냥한 목록이 다른 창에 덮였으면 굴리지 않고 그 창을 알린다`() {
        val uc = covered(Cover.By(listOf(ViewNode("Dialog", "Dialog.kt", 9, 0, 300, 200, 400, window = 1))))
        fx.renderer.popup = { _, _ -> Popup(1, listOf(0, 300, 200, 400)) }
        val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = "Card.kt:10", by = "test") }
        assertEquals(ScrollResult.Missed(Miss.Behind("Card.kt:10", Coverer(null, "Dialog", listOf(0, 300, 200, 400)))), scrolled)
        assertTrue(fx.renderer.scrolls.isEmpty())
        assertEquals(InputDelivery.NOT_SENT, ActionPolicy.assess(scrolled).delivery)
    }

    @Test fun `until 은 한 화면마다 보고, 들어오면 조각마다 보다가 다 보이면 멈춘다`() {
        val uc = opened()
        scrollable(listOf(node("Text", 5, 0), node("Button", 10, 3550)))
        val scrolled = runBlocking { uc.live.scroll(10.0, horizontal = false, at = null, by = "test", until = "Card.kt:10") } as ScrollResult.Settled
        assertEquals(0f to 1800f, wheeled())
        assertEquals(listOf(0, 1750, 200, 1850), scrolled.found?.box)
        assertEquals("Card.kt:10", scrolled.found?.at)
    }

    @Test fun `until 대상이 이미 다 보이면 굴리지 않고, 못 찾으면 상한까지 굴려 found 가 빈다`() {
        val uc = opened()
        scrollable(listOf(node("Text", 5, 0), node("Button", 10, 2500)))
        val here = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test", until = "Card.kt:5") } as ScrollResult.Settled
        assertTrue(fx.renderer.scrolls.isEmpty() && !here.moved, "$here")
        assertEquals("Card.kt:5", here.found?.at)
        val visible = ActionPolicy.assess(here)
        assertEquals(InputDelivery.NOT_SENT, visible.delivery)
        assertTrue(visible.ok)
        val none = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test", until = "Card.kt:99") } as ScrollResult.Settled
        assertEquals(0f to 1600f, wheeled())
        assertTrue(none.sought && none.found == null, "$none")
        val missed = ActionPolicy.assess(none)
        assertEquals(InputDelivery.SENT, missed.delivery)
        assertEquals(ActionOutcome.FAILED, missed.action)
        assertEquals(RenderState(YES, YES), missed.render.overall)
        assertEquals(false, missed.ok)
    }

    @Test fun `스크롤 상한에서 일부만 보인 목표는 발견한 항목을 남기되 도달하지 못했다`() {
        val uc = opened()
        scrollable(listOf(node("Button", 10, 3550)))
        val result = runBlocking { uc.live.scroll(1.0, false, null, "test", "Card.kt:10") } as ScrollResult.Settled
        assertEquals(0.5, result.found?.visible)
        val assessment = ActionPolicy.assess(result)
        assertEquals(ActionOutcome.FAILED, assessment.action)
        assertEquals(RenderState(YES, YES), assessment.render.overall)
        assertEquals(false, assessment.ok)
    }

    @Test fun `스크롤 전에 이미 다 보인 목표는 후속 그림이 실패해도 달성했다`() {
        val uc = opened()
        scrollable(listOf(node("Button", 10, 300)))
        fx.renderer.onLook = { if (fx.renderer.looks.get() > 1) fx.renderer.lookFails = "그리기 실패" }
        val result = runBlocking { uc.live.scroll(1.0, false, null, "test", "Card.kt:10") }
        val assessment = ActionPolicy.assess(result)
        assertTrue(fx.renderer.scrolls.isEmpty())
        assertEquals(ActionOutcome.SUCCEEDED, assessment.action)
        assertEquals(RenderState(NO, UNKNOWN), assessment.render.overall)
        assertEquals(false, assessment.ok)
    }

    @Test fun `화면 수 없이 빈 until 은 한 화면만, 대상이 있으면 10화면까지 굴린다`() {
        val uc = opened()
        for ((until, px) in listOf("" to 1600f, " " to 1600f, "Card.kt:99" to 16000f)) {
            scrollable(listOf(node("Text", 5, 0)))
            fx.renderer.scrolls.clear()
            val scrolled = runBlocking { uc.live.scroll(null, horizontal = false, at = null, by = "test", until = until) } as ScrollResult.Settled
            assertEquals(0f to px, wheeled(), "until='$until'")
            assertEquals(until.isNotBlank(), scrolled.sought, "until='$until'")
        }
    }

    private data class Reads(val looks: Int, val lists: Int, val semantics: Int)

    private fun readsBetweenWheels(scroll: () -> Unit): Reads = with(fx.renderer) {
        val roll = onScroll
        val at = ArrayList<Reads>()
        onScroll = { dx, dy -> at += Reads(looks.get(), listReads.get(), semanticsReads.get()); roll(dx, dy) }
        scroll()
        Reads(at.last().looks - at.first().looks, at.last().lists - at.first().lists, at.last().semantics - at.first().semantics)
    }

    private fun rows(count: Int) {
        var offset = 0
        fun redraw() {
            val items = (0 until count).map { ListItem(it, null, 0, it * 400 - offset, 1000, 400) }.filter { it.y + it.height > 0 && it.y < 2000 }
            fx.renderer.liveTree = LiveTree(
                1000, 2000, items.map { ViewNode("Row", "Card.kt", 20, 0, it.y, 1000, it.y + it.height) },
                listOf(LazyList(0, 0, 1000, 2000, true, count, items.map { LazyItem(it.index, it.index, 0, it.y, 1000, it.y + it.height) })),
                listOf(ListState(1, true, count, 1000, 2000, 0, true, true, items, 0 to 0)),
                items.map { SemanticNode(0, it.y, 1000, it.y + it.height, Semantics(text = "${it.index + 1}번")) },
            )
        }
        fx.renderer.onScroll = { _, dy -> offset = (offset + dy.toInt()).coerceIn(0, count * 400 - 2000); redraw() }
        redraw()
    }

    @Test fun `굴리는 동안 화면을 읽는 횟수는 대상이 요구하는 만큼이다`() {
        val uc = opened()
        fun reads(until: String?) = readsBetweenWheels { runBlocking { uc.live.scroll(2.0, horizontal = false, at = null, by = "test", until = until) } }
        scrollable(listOf(node("Text", 5, 0)))
        assertEquals(Reads(0, 16, 16), reads(null), "목록 없는 화면")
        scrollable(listOf(node("Text", 5, 0)))
        assertEquals(Reads(2, 20, 20), reads("Card.kt:99"), "목록 밖 소스 줄")
        scrollable(listOf(node("Text", 5, 0)))
        assertEquals(Reads(0, 20, 22), reads("없는 글자"), "목록 밖 글자")
        rows(30)
        assertEquals(Reads(0, 16, 16), reads(null), "목록")
        rows(30)
        assertEquals(Reads(0, 22, 16), reads("Card.kt:20#30"), "목록 안 소스 줄")
        rows(30)
        assertEquals(Reads(0, 22, 18), reads("없는 글자"), "목록 안 글자")
        rows(30)
        assertEquals(Reads(0, 11, 9), reads("8번"), "목록 안에서 찾은 글자")
        rows(10)
        assertEquals(Reads(0, 16, 10), reads(null), "도중에 끝에 닿은 목록")
    }

    @Test fun `음수는 위로, 가로는 가로로, 끝이면 moved 가 거짓이다`() {
        val uc = opened()
        scrollable(listOf(node("Button", 10, 300)), end = 0)
        val up = runBlocking { uc.live.scroll(-0.5, horizontal = true, at = null, by = "test") } as ScrollResult.Settled
        assertEquals(-400f to 0f, wheeled())
        assertEquals("horizontal", up.container!!.axis)
        assertTrue(!up.moved, "$up")
        val assessment = ActionPolicy.assess(up)
        assertEquals(InputDelivery.SENT, assessment.delivery)
        assertTrue(assessment.ok)
    }

    @Test fun `굴린 뒤 화면을 못 그렸으면 나타남 · 사라짐을 싣지 않는다`() {
        val uc = opened()
        fx.renderer.liveTree = LiveTree(1000, 2000, emptyList(), semantics = listOf(SemanticNode(0, 100, 200, 200, Semantics(text = "행"))))
        fx.renderer.onScroll = { _, _ -> fx.renderer.lookFails = "흔들리는 렌더"; fx.renderer.liveTree = LiveTree(1000, 2000, emptyList()) }
        val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = null, by = "test") } as ScrollResult.Settled
        assertEquals("흔들리는 렌더", scrolled.result.shot.out.message?.text)
        assertTrue(scrolled.appeared.isEmpty() && scrolled.disappeared.isEmpty(), "$scrolled")
        val assessment = ActionPolicy.assess(scrolled)
        assertEquals(ActionOutcome.SUCCEEDED, assessment.action)
        assertEquals(RenderState(NO, UNKNOWN), assessment.render.overall)
        assertEquals(false, assessment.ok)
    }

    @Test fun `한 번에 10화면까지만 굴린다`() {
        val uc = opened()
        scrollable(listOf(node("Text", 5, 0)))
        runBlocking { uc.live.scroll(100.0, horizontal = false, at = null, by = "test") }
        assertEquals(0f to 16000f, wheeled())
    }

    @Test fun `at 은 그 노드의 박스 가운데에 넣고 한 화면도 그 박스 기준이다`() {
        val uc = opened()
        scrollable(listOf(ViewNode("LazyColumn", "Card.kt", 30, 600, 200, 800, 700)))
        val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = "Card.kt:30", by = "test") } as ScrollResult.Settled
        assertEquals(0f to 400f, wheeled())
        assertTrue(fx.renderer.scrolls.all { it[0] == 700f && it[1] == 450f }, "${fx.renderer.scrolls}")
        assertEquals(Container("Card.kt:30", listOf(600, 200, 800, 700), "vertical"), scrolled.container)
    }

    @Test fun `at 이 여럿이면 굴리지 않고 고르게 한다`() {
        val uc = opened()
        scrollable(listOf(node("Row", 10, 100), node("Row", 10, 500)))
        val scrolled = runBlocking { uc.live.scroll(1.0, horizontal = false, at = "Card.kt:10", by = "test") }
        assertTrue((scrolled as ScrollResult.Missed).miss is Miss.Choose)
        assertTrue(fx.renderer.scrolls.isEmpty())
    }

    @Test fun `겨냥이 잘못 쓰였으면 아무것도 하지 않는다`() {
        val uc = opened()
        assertTrue((runBlocking { uc.live.touchAt("Card.kt", "tap", "test", settle = true) } as TouchResult.Missed).miss is Miss.BadAt)
        assertTrue((runBlocking { uc.live.scroll(1.0, false, "Card.kt:x", "test") } as ScrollResult.Missed).miss is Miss.BadAt)
        assertEquals(0, fx.renderer.looks.get())
    }

}
