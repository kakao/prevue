package prevue.application.service

import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.DeviceModel
import prevue.application.domain.model.FocusResult
import prevue.application.domain.model.ScreenSize
import prevue.daemon.fake.Fixture
import prevue.infrastructure.controller.http.mapper.toJson
import prevue.daemon.fake.TestGraph
import prevue.daemon.fake.awaitBoardFilled

class SessionResizeServiceTest {
    private val fx = Fixture()

    @AfterEach fun tearDown() = fx.close()

    private fun opened(): TestGraph =
        fx.graph().also { runBlocking { it.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }; it.workspace.awaitBoardFilled() }

    @Test fun `focus 응답은 그린 기기와 dp 크기를 size 로 싣는다`() {
        val uc = opened()
        val device = runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Device(DeviceModel.GALAXY_S26)) }
        assertEquals(ScreenSize.Device(DeviceModel.GALAXY_S26), device.size)
        assertEquals(ScreenSize.Device(DeviceModel.GALAXY_S26).toJson(), FocusResult.On(0, device.result, device.size).toJson()["size"])
        val dp = runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(700, 640)) }
        assertEquals(ScreenSize.Dp(700, 640), dp.size)
    }

    @Test fun `정해진 dp 크기끼리는 세션을 다시 열지 않고 그 자리에서 바꾼다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(320, 640)) }
        val opens = fx.renderer.opened.size
        val focused = runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(700, 640)) }
        assertEquals(opens, fx.renderer.opened.size)
        assertEquals("700", fx.renderer.resized.last().params["widthDp"])
        assertEquals("700", ws.now.current!!.params["widthDp"])
        assertEquals(ScreenSize.Dp(700, 640), uc.status.read().size)
        assertTrue(focused.result.shot.out.ok)
        runBlocking { uc.live.sendSize(ScreenSize.Dp(673, 841), "viewer") }
        assertEquals(opens, fx.renderer.opened.size)
        assertEquals("673", ws.now.current!!.params["widthDp"])
    }

    @Test fun `세션 유지 크기 바꾸기는 스트림 주소를 새로 찍지 않는다`() {
        val uc = opened()
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(320, 640)) }
        val attached = uc.workspace.now.focusAttachedAt
        runBlocking { uc.live.sendSize(ScreenSize.Dp(400, 640), "viewer") }
        assertEquals(attached, uc.workspace.now.focusAttachedAt)
    }

    @Test fun `다시 열어야 크기를 따르는 프리뷰는 정해진 dp끼리도 세션을 다시 열고 세션 유지를 알리지 않는다`() {
        val uc = opened()
        fx.renderer.reopensToResize = true
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(320, 640)) }
        assertEquals(false, uc.status.read().inPlace)
        val opens = fx.renderer.opened.size
        runBlocking { uc.live.sendSize(ScreenSize.Dp(400, 640), "viewer") }
        assertEquals(opens + 1, fx.renderer.opened.size)
        assertEquals(emptyList<Any>(), fx.renderer.resized)

        fx.renderer.reopensToResize = false
        runBlocking { uc.live.resize(ScreenSize.Dp(420, 640), "viewer") }
        assertEquals(true, uc.status.read().inPlace)
    }

    @Test fun `크기 인자 없는 원래 크기에서 dp로 가는 첫 크기는 세션을 다시 열지 않고 세션 유지를 알린다`() {
        val uc = opened()
        runBlocking { uc.boards.focus(0, by = "test") }
        assertEquals(true, uc.status.read().inPlace)
        val opens = fx.renderer.opened.size
        val attached = uc.workspace.now.focusAttachedAt
        runBlocking { uc.live.resize(ScreenSize.Dp(320, 640), "viewer") }
        assertEquals(opens, fx.renderer.opened.size)
        assertEquals("320", fx.renderer.resized.single().params["widthDp"])
        assertEquals(attached, uc.workspace.now.focusAttachedAt)
        assertEquals(ScreenSize.Dp(320, 640), uc.status.read().size)
    }

    @Test fun `기기 · 원래 크기로 오가는 크기는 세션을 다시 연다`() {
        val uc = opened()
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(320, 640)) }
        val opens = fx.renderer.opened.size
        runBlocking { uc.live.resize(ScreenSize.Device(DeviceModel.GALAXY_S26), "viewer") }
        assertEquals(opens + 1, fx.renderer.opened.size)
        runBlocking { uc.live.resize(ScreenSize.Dp(320, 640), "viewer") }
        assertEquals(opens + 2, fx.renderer.opened.size)
        runBlocking { uc.live.resize(ScreenSize.Original, "viewer") }
        assertEquals(opens + 3, fx.renderer.opened.size)
        assertEquals(emptyList<Any>(), fx.renderer.resized)
    }

    @Test fun `세션이 크기 바꾸기를 거절하면 다시 열어 그린다`() {
        val uc = opened()
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(320, 640)) }
        fx.renderer.resizeRefused = true
        val opens = fx.renderer.opened.size
        runBlocking { uc.live.resize(ScreenSize.Dp(400, 640), "viewer") }
        assertEquals(opens + 1, fx.renderer.opened.size)
        assertEquals("400", fx.renderer.opened.last().params["widthDp"])
    }

    @Test fun `같은 dp 크기를 다시 받으면 세션을 다시 열지 않는다`() {
        val uc = opened()
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(320, 640)) }
        val opens = fx.renderer.opened.size
        runBlocking { uc.live.sendSize(ScreenSize.Dp(320, 640), "viewer") }
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(320, 640)) }
        assertEquals(opens, fx.renderer.opened.size)
        assertEquals(emptyList<Any>(), fx.renderer.resized)
        assertEquals(ScreenSize.Dp(320, 640), uc.status.read().size)
    }
}
