package prevue.inbound.http.controller.browser

import prevue.outbound.bindings.SystemClocks
import app.cash.turbine.test
import prevue.domain.model.Pointed
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.filterNot
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.server.fake.Fixture
import prevue.server.fake.LaneSpy
import prevue.server.fake.realDispatchers
import prevue.common.PrevueDispatchers
import prevue.inbound.http.controller.http.Relay
import prevue.domain.model.DeviceModel
import prevue.domain.model.ReloadResult
import prevue.domain.model.ScreenSize
import prevue.server.fake.awaitState
import prevue.server.fake.observedSource
import prevue.server.fake.awaitUntil
import prevue.server.fake.awaitValue
import prevue.server.fake.eventually
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.watching

class BrowserPresenterTest {
    private val fx = Fixture()
    private val uc = fx.graph()
    private val presenter = fx.entryPoints(uc).let { uc.presenter }
    private val input = uc.browserInput
    private val pointing = uc.browserPointing

    @AfterEach fun tearDown() = fx.close()

    private fun opened(): BrowserState {
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }; uc.workspace.awaitBoardFilled()
        return now()
    }

    @Test fun `스트림 주소는 태스크가 걸린 뒤에만 낸다`() {
        opened()
        val gate = CountDownLatch(1)
        fx.renderer.showGate = gate
        fx.renderer.showEntered.drainPermits()
        input.enterFocus(1)
        assertTrue(fx.renderer.showEntered.tryAcquire(5, TimeUnit.SECONDS))
        assertNull(now().focus?.streamUrl, "태스크가 걸리기 전에 스트림 주소가 나왔다")

        gate.countDown(); fx.renderer.showGate = null
        runBlocking { presenter.drain() }
        val state = now()
        assertEquals(BrowserState.Screen.FOCUS, state.screen)
        assertEquals("Card1", state.focus!!.previewId)
        assertNotNull(state.focus!!.streamUrl)

        input.exitFocus(); runBlocking { presenter.drain() }
        assertEquals(BrowserState.Screen.BOARD, now().screen)
    }

    @Test fun `크기 연타는 그리는 동안 들어온 마지막 크기 하나만 그린다`() {
        opened()
        input.enterFocus(0); runBlocking { presenter.drain() }
        val before = fx.renderer.opened.size
        val gate = CountDownLatch(1)
        fx.renderer.showGate = gate
        fx.renderer.showEntered.drainPermits()
        input.resize(ScreenSize.Device(DeviceModel.GALAXY_S26))
        assertTrue(fx.renderer.showEntered.tryAcquire(5, TimeUnit.SECONDS))
        input.resize(ScreenSize.Dp(400, 700))
        input.resize(ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8))
        gate.countDown(); fx.renderer.showGate = null
        awaitUntil("마지막 크기로 다시 연다") { fx.renderer.opened.size == before + 2 && now().focus?.streamUrl != null }
        assertEquals(ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8), now().focus?.size)
        assertEquals("spec:width=2448px,height=1848px,dpi=420,orientation=landscape", fx.renderer.opened.last().params["device"])
        assertTrue(now().focus!!.interactive)
        assertEquals(420.0 / 160, now().focus!!.pxPerDp)
    }

    @Test fun `숨은 탭의 카드 완료는 뷰어에 보이는 상태를 바꾸지 않는다`() {
        opened()
        val gate = CountDownLatch(1)
        fx.renderer.writeHold = "Card1" to gate
        val held = CoroutineScope(Dispatchers.Default).launch { uc.boards.drawCard(1, force = true, by = "test") }
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS))
        runBlocking { uc.tabs.openPreview(fx.previewFile("B").path, null, emptyMap(), "test") }
        uc.workspace.awaitBoardFilled()
        runBlocking { uc.boards.awaitFills() }
        val hidden = { uc.workspace.now.tabs.first().board!!.cards[1] }
        val before = hidden().result
        val shown = now()

        gate.countDown()
        runBlocking { held.join() }
        assertTrue(hidden().result !== before)
        assertEquals(shown.copy(version = 0), now().copy(version = 0))
    }

    @Test fun `에이전트가 켜도 태스크가 걸리기 전에는 스트림 주소를 내지 않는다`() {
        opened()
        val gate = CountDownLatch(1)
        fx.renderer.showGate = gate
        fx.renderer.showEntered.drainPermits()
        val on = CoroutineScope(Dispatchers.Default).launch { uc.boards.focus(1, by = "agent") }
        assertTrue(fx.renderer.showEntered.tryAcquire(5, TimeUnit.SECONDS))
        val entering = awaitState { it.screen == BrowserState.Screen.FOCUS }
        assertNull(entering.focus!!.streamUrl, "태스크가 걸리기 전에 스트림 주소가 나왔다")

        gate.countDown(); fx.renderer.showGate = null
        runBlocking { on.join() }
        awaitState { it.focus?.streamUrl != null }
    }

    @Test fun `진입 렌더가 예외로 끝나도 스트림 주소는 나온다`() {
        opened()
        fx.renderer.showThrows = IllegalStateException("렌더러가 죽었다")
        runBlocking { runCatching { uc.boards.focus(1, by = "agent") } }
        awaitState { it.screen == BrowserState.Screen.FOCUS && it.focus?.streamUrl != null }
    }

    @Test fun `켠 채 다른 장으로 옮기면 스트림 주소가 바뀐다`() {
        opened()
        runBlocking { uc.boards.focus(0, by = "agent") }
        val first = awaitState { it.focus?.streamUrl != null }.focus!!.streamUrl
        runBlocking { uc.boards.focus(2, by = "agent") }
        awaitState { it.focus?.previewId == "Card2" && it.focus?.streamUrl != null && it.focus?.streamUrl != first }
    }

    @Test fun `인터랙티브 중 다시 그려도 스트림 주소는 그대로다`() {
        opened()
        input.enterFocus(0); runBlocking { presenter.drain() }
        val url = now().focus!!.streamUrl
        runBlocking { uc.live.rerender("test") }
        assertEquals(url, now().focus!!.streamUrl)
    }

    @Test fun `라이브 프레임 크기가 바뀌면 정착 전에도 상태에 새 크기가 실린다`() {
        opened()
        input.enterFocus(0); runBlocking { presenter.drain() }
        fx.renderer.frames.add(prevue.domain.model.Frame(true, false, prevue.domain.model.Bitmap(630, 520, IntArray(630 * 520)), 0, 0, 0))
        runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
        val updated = awaitState { it.focus?.liveWidth == 630 && it.focus?.liveHeight == 520 }
        assertEquals(630, updated.focus!!.liveWidth)
        assertEquals(520, updated.focus!!.liveHeight)
    }

    @Test fun `이름이 하나뿐인 파일은 바로 풀패스로 남는다`() {
        opened(); awaitIndex()
        val result = runBlocking { pointing.point("Cards.kt", 3, Pointed("Text", listOf("Text"), null, "Card0")) }
        assertTrue(result is BrowserPresenter.PointResult.Selected)
        assertEquals("@${fx.file.path}#L3", (result as BrowserPresenter.PointResult.Selected).selection.ref)
    }

    @Test fun `이름이 갈리면 고르게 하고 고른 것은 기억한다`() {
        opened(); awaitIndex()
        assertEquals(BrowserPresenter.PointResult.NeedChoice, runBlocking { pointing.point("Dup.kt", 1, Pointed(null, emptyList(), null, "Card0")) })
        val choice = now().choice!!
        assertEquals(2, choice.candidates.size)

        val picked = choice.candidates.last()
        val result = runBlocking { pointing.choose(picked) } as BrowserPresenter.PointResult.Selected
        assertEquals("@$picked#L1", result.selection.ref)
        assertNull(now().choice)

        val again = runBlocking { pointing.point("Dup.kt", 7, Pointed(null, emptyList(), null, "Card0")) } as BrowserPresenter.PointResult.Selected
        assertEquals("@$picked#L7", again.selection.ref)
    }

    @Test fun `고른 파일이 사라지면 기억을 버리고 남은 경로로 간다`() {
        opened(); awaitIndex()
        runBlocking { pointing.point("Dup.kt", 1, Pointed(null, emptyList(), null, "Card0")) }
        val candidates = now().choice!!.candidates
        val picked = candidates.last()
        runBlocking { pointing.choose(picked) }

        java.io.File(picked).delete()
        uc.sourceFiles.update(emptyList(), listOf(java.io.File(picked).observedSource()))

        val after = runBlocking { pointing.point("Dup.kt", 4, Pointed(null, emptyList(), null, "Card0")) } as BrowserPresenter.PointResult.Selected
        assertEquals("@${candidates.first()}#L4", after.selection.ref)
    }

    @Test fun `컴파일이 실패하면 낡음 줄과 보드 한 줄이 그것을 말한다`() {
        opened()
        fx.compiler.ok = false
        runBlocking { uc.hotReload.applySave(listOf(fx.file.path), "watch") }
        val state = now()
        assertEquals(listOf("The compile failed, so the image you see is from before this save"), state.stale.map { it.head.text })
        assertTrue(state.boardNote!!.text.startsWith("Compile failed"), state.boardNote?.text)
        assertEquals(listOf("Compile", "Total"), state.timing.map { it.label.text })
    }

    @Test fun `한 장 보기에서 이전 조작이 늦게 정착해도 컴파일 오류가 남고 고쳐서 다시 그리면 사라진다`() {
        opened()
        runBlocking {
            uc.boards.focus(0, by = "test")
            val files = listOf(fx.file.path)
            val release = CompletableDeferred<Unit>()
            fx.renderer.onLook = { release.await() }
            uc.engine.shots.test {
                uc.live.touch("tap", 1, 1, "viewer", settle = false)
                fx.compiler.ok = false
                val failed = uc.hotReload.applySave(files, "watch") as ReloadResult.CompileFailed
                val before = presenter.current()
                assertNotNull(before.error)
                assertTrue(before.stale.isNotEmpty())

                release.complete(Unit)
                assertFalse(awaitItem().claimed)
                uc.tabs.catchUp("viewer")
                assertNull(uc.engine.unrecorded)
                val after = presenter.current()
                assertEquals(before.error, after.error)
                assertEquals(before.stale, after.stale)
                assertSame(failed, uc.workspace.now.lastResult)
            }

            fx.compiler.ok = true
            val saved = uc.hotReload.applySave(files, "watch") as ReloadResult.Rendered
            assertTrue(saved.result.ok)
            val fixed = presenter.current()
            assertEquals(BrowserState.Screen.FOCUS, fixed.screen)
            assertNull(fixed.error)
            assertTrue(fixed.stale.isEmpty())
        }
    }

    @Test fun `인터랙티브에 들어가면 스트림을 켜고 나오면 끈다`() {
        opened()
        runBlocking {
            uc.watching.test {
                assertEquals(false, awaitItem())
                input.enterFocus(0); presenter.drain()
                assertEquals(true, awaitItem())
                input.exitFocus(); presenter.drain()
                assertEquals(false, awaitItem())
            }
        }
    }

    @Test fun `보드에서 시스템 UI를 바꾸려 하면 도구 이름 없이 할 일을 알린다`() {
        opened()
        runBlocking {
            presenter.events.filterIsInstance<UiEvent.Flash>().test {
                input.systemUi(prevue.domain.model.SystemUi.ON)
                presenter.drain()
                assertEquals("Request failed: Open a card on its own to change its size or system UI", awaitItem().text.text)
                cancelAndIgnoreRemainingEvents()
            }
        }
    }

    @Test fun `던진 의도는 순서대로 처리하고 실패는 알림으로 남긴다`() {
        opened()
        runBlocking {
            presenter.events.filterIsInstance<UiEvent.Flash>().test {
                input.enterFocus(99)
                input.enterFocus(1)
                presenter.drain()
                assertEquals("Card1", presenter.current().focus!!.previewId)
                val flash = awaitItem()
                assertTrue(flash.text.text.startsWith("Request failed"), flash.text.text)
            }
        }
    }

    @Test fun `줄이 막힌 동안 던진 의도는 던진 순서대로 에이전트 뒤에 선다`() {
        opened()
        val gate = CountDownLatch(1)
        fx.renderer.showGate = gate
        fx.renderer.showEntered.drainPermits()
        val agent = CoroutineScope(Dispatchers.Default).launch { uc.live.rerender("agent") }
        try {
            assertTrue(fx.renderer.showEntered.tryAcquire(5, TimeUnit.SECONDS))
            input.enterFocus(1)
            input.exitFocus()
            input.enterFocus(2)
            input.exitFocus()
        } finally { gate.countDown(); fx.renderer.showGate = null }
        runBlocking { agent.join(); presenter.drain() }
        val state = now()
        assertEquals(BrowserState.Screen.BOARD, state.screen)
        assertEquals(2, runBlocking { uc.status.read() }.board!!.focus)
    }

    @Test fun `줄이 막힌 동안 던진 터치는 던진 순서대로 닿는다`() {
        opened()
        input.enterFocus(0); runBlocking { presenter.drain() }
        fx.renderer.touches.clear()
        val gate = CountDownLatch(1)
        fx.renderer.showGate = gate
        fx.renderer.showEntered.drainPermits()
        val agent = CoroutineScope(Dispatchers.Default).launch { uc.boards.focus(1, by = "agent") }
        try {
            assertTrue(fx.renderer.showEntered.tryAcquire(5, TimeUnit.SECONDS))
            for (i in 0 until 20) input.touch(if (i % 2 == 0) "press" else "release", i, i)
            assertTrue(fx.renderer.touches.isEmpty(), "줄을 쥔 에이전트보다 먼저 닿았다")
        } finally { gate.countDown(); fx.renderer.showGate = null }
        runBlocking { agent.join(); presenter.drain() }
        assertEquals((0 until 20).toList(), fx.renderer.touches.map { it.second })
    }

    @Test fun `줄을 잡은 뒤의 일은 줄을 선 스레드에서 돌지 않는다`() {
        val caller = Thread.currentThread()
        var ran: Thread? = null
        val job = CoroutineScope(Dispatchers.Default).launch(start = CoroutineStart.UNDISPATCHED) { uc.workspace.exclusive { ran = Thread.currentThread() } }
        runBlocking { job.join() }
        assertTrue(ran != null && ran !== caller, "줄을 선 스레드에서 일을 했다")
    }

    @Test fun `진행과 정착은 알림을 내지 않고 정착 뒤에도 알약 시간이 남는다`() {
        opened()
        runBlocking {
            presenter.events.filterNot { it == UiEvent.GalleryShots }.test {
                uc.hotReload.applySave(listOf(fx.file.path), "watch"); uc.workspace.awaitBoardFilled()
                input.enterFocus(0); presenter.drain()
                input.touch("tap", 1, 1); presenter.drain()
                eventually(2_000) { now().settle != null }
                expectNoEvents()
            }
        }
        val state = now()
        assertTrue(Regex("Settled · frames \\d+ · tick \\d+ms").matches(state.settle?.text.orEmpty()), state.settle?.text)
        assertNotNull(state.timing.singleOrNull { it.head }, state.timing.toString())
    }

    @Test fun `보드가 다 찰 때까지 바쁘고 다 차면 보드 시간이 선다`() {
        opened()
        fx.renderer.hold = CountDownLatch(1)
        fx.renderer.holdAfter = fx.renderer.shown.size + 1
        try {
            runBlocking { uc.hotReload.applySave(listOf(fx.file.path), "watch") }
            val mid = awaitState { it.boardNote?.text == "1/3" }
            assertTrue(mid.busy)
        } finally { fx.renderer.holdAfter = Int.MAX_VALUE; fx.renderer.hold.countDown() }
        val done = awaitState { !it.busy && it.timing.any { row -> row.label.text == "Board of 3" } }
        assertEquals("First", done.timing.single { it.head }.label.text)
        assertEquals("3 previews · Cards.kt", done.boardNote?.text)
    }

    @Test fun `다음 일이 첫 장을 그리는 동안에는 지난 일의 시간 줄을 싣지 않는다`() {
        opened()
        awaitState { it.timing.any { row -> row.label.text == "Board of 3" } }
        val gate = CountDownLatch(1)
        fx.renderer.showGate = gate
        fx.renderer.showEntered.drainPermits()
        val save = CoroutineScope(Dispatchers.Default).launch { uc.hotReload.applySave(listOf(fx.file.path), "watch") }
        try {
            assertTrue(fx.renderer.showEntered.tryAcquire(5, TimeUnit.SECONDS))
            awaitState { it.busy && it.timing.isEmpty() }
        } finally { gate.countDown(); fx.renderer.showGate = null }
        runBlocking { save.join() }
        val done = awaitState { !it.busy && it.timing.any { row -> row.label.text == "Board of 3" } }
        assertEquals("First", done.timing.single { it.head }.label.text)
    }

    @Test fun `첫 렌더는 콜드이고 다음 렌더부터 첫 장이다`() {
        assertEquals("Cold", opened().timing.single { it.head }.label.text)
        runBlocking { uc.live.rerender("test") }
        assertEquals("First", now().timing.single { it.head }.label.text)
    }

    @Test fun `마지막 탭을 닫으면 빈 화면이고 오류도 알약 재료도 없다`() {
        opened()
        runBlocking { uc.tabs.closeTab(fx.file.path, "test") }
        val state = now()
        assertEquals(BrowserState.Screen.EMPTY, state.screen)
        assertNull(state.error)
        assertTrue(state.timing.isEmpty())
        assertNull(state.who)
        assertFalse(state.busy)
    }

    @Test fun `카드의 옛 호출자 고치기가 끝나면 진행을 걷는다`() {
        opened()
        fx.compiler.overlay = setOf("lib.ThemeKt")
        fx.compiler.callers = listOf(fx.file)
        fx.renderer.exceptions += "View layout failed\njava.lang.NoSuchMethodError: 'void lib.ThemeKt.Wheel(java.lang.String, androidx.compose.runtime.Composer, int)'"
        runBlocking { uc.boards.drawCard(1, force = true, by = "test") }
        val state = awaitState { !it.busy }
        assertEquals("3 previews · Cards.kt", state.boardNote?.text)
    }

    @Test fun `렌더가 실패하면 보드 한 줄이 그 실패를 말하고 다음 성공이 걷는다`() {
        opened()
        fx.renderer.exceptions += "java.lang.IllegalStateException: boom\nView layout failed"
        runBlocking { uc.hotReload.applySave(listOf(fx.file.path), "watch") }; uc.workspace.awaitBoardFilled()
        val failed = now()
        assertTrue(failed.boardNote!!.text.endsWith("java.lang.IllegalStateException: boom"), failed.boardNote?.text)
        runBlocking { uc.hotReload.applySave(listOf(fx.file.path), "watch") }; uc.workspace.awaitBoardFilled()
        assertEquals("3 previews · Cards.kt", awaitState { !it.busy }.boardNote?.text)
    }

    @Test fun `프리뷰 파일 목록이 바뀐 알림은 상태를 다시 짓지 않는다`() {
        opened()
        uc.workspace.state.awaitState("보드 시간") { it.boardFill != null }
        presenter.state.awaitState("뷰어 상태가 보드 시간까지") { it.timing == now().timing }
        val before = presenter.state.value.version
        runBlocking {
            presenter.events.filterNot { it == UiEvent.GalleryShots }.test {
                uc.watchers.indexPreviewFiles()
                assertEquals(UiEvent.PreviewFiles, awaitItem())
                assertEquals(before, presenter.state.value.version)
            }
        }
    }

    @Test fun `첫 상태를 읽는 도중 보드가 다 차도 그 보드를 발행한다`() {
        val firstRead = AtomicBoolean(false)
        val readEntered = CountDownLatch(1)
        val boardFilled = CountDownLatch(1)
        val raced = fx.graph(memory = {
            if (firstRead.compareAndSet(true, false)) {
                readEntered.countDown()
                boardFilled.await(10, TimeUnit.SECONDS)
            }
            null
        })
        firstRead.set(true)
        val published = raced.presenter.state
        try {
            assertTrue(readEntered.await(5, TimeUnit.SECONDS), "첫 상태를 읽지 않았다")
            runBlocking { raced.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
            raced.workspace.awaitBoardFilled()
            raced.workspace.state.awaitState("보드 시간") { it.boardFill != null }
        } finally { boardFilled.countDown() }
        published.awaitState("다 찬 보드 발행") { it.screen == BrowserState.Screen.BOARD && !it.busy }
    }

    @Test fun `탭이 넘쳐 오래 안 본 탭을 닫으면 그 파일 이름으로 알린다`() {
        opened()
        runBlocking {
            presenter.events.filterIsInstance<UiEvent.Flash>().test {
                for (i in 1..10) uc.tabs.openPreview(fx.previewFile("Extra$i", 1).path, null, emptyMap(), "test")
                assertEquals("Closed the Cards.kt tab you hadn't looked at in a while", awaitItem().text.text)
            }
        }
    }

    @Test fun `화면 상태는 default 의 한 줄 뷰에서 짓는다`() {
        val default = LaneSpy(realDispatchers.default)
        val io = LaneSpy(realDispatchers.io)
        val target = ViewerTarget({ null to null }, null, null, null)
        val relay = Relay(fx.scope, realDispatchers)
        val own = BrowserPresenter(SystemClocks.wall, relay, uc.status, uc.live, target, PrevueDispatchers(io, default))
        val ran = try { runBlocking { own.onLine { LaneSpy.current() } } } finally { relay.job.cancel() }
        assertEquals(listOf(1 to "prevue-viewer"), default.lanes())
        assertSame(default.view("prevue-viewer"), ran, "화면 상태가 청한 뷰에서 돌지 않았다")
        assertEquals(emptyList<LaneSpy.View>(), io.views)
    }

    private fun now() = runBlocking { presenter.current() }

    private fun awaitState(timeoutMs: Long = 5_000, ok: (BrowserState) -> Boolean): BrowserState =
        awaitValue({ now().let { state -> "상태: busy=${state.busy} note=${state.boardNote} timing=${state.timing}" } }, timeoutMs) { now().takeIf(ok) }

    private fun awaitIndex() = awaitUntil("색인이 서기") { uc.catalog.sourceIndex() != null }

    @Test fun `산출물 없는 공통 파일은 화면에 빌드 안내만 남기고 그림을 기다리지 않는다`() {
        opened()
        val shared = fx.previewFile("Platform").apply { appendText("expect fun platform(): String\n") }
        fx.compiler.unbuilt = setOf("demo.PlatformKt")
        runBlocking { uc.tabs.openFile(shared.observedSource().id, null, "viewer") }
        val state = now()
        assertEquals(shared.canonicalPath, state.board?.file)
        assertTrue(state.board!!.groups.isEmpty())
        assertNull(state.who)
        assertEquals(1, state.stale.size)
        assertFalse(state.busy)
        assertNull(state.boardNote)
        assertNull(state.error)
    }
}
