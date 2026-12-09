package prevue.application.domain.rule

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import prevue.application.domain.model.AppInsets
import prevue.application.domain.model.DeviceModel
import prevue.application.domain.model.ScreenSize
import prevue.application.domain.model.PreviewSpec

class SessionResizeTest {
    private fun spec(vararg params: Pair<String, String>) = PreviewSpec("demo.Card", "card", mapOf(*params), null, 0)
    private fun bars(size: ScreenSize.Dp) = size.applyTo(spec("showSystemUi" to "true"))

    @Test fun `둘 다 정해진 dp이고 크기만 다르면 갈 크기를 낸다`() {
        val dp = SessionResize.between(spec("widthDp" to "360", "heightDp" to "780"), spec("widthDp" to "700", "heightDp" to "780"))
        assertEquals(SessionResize.Change.InPlace(700, 780), dp)
    }

    @Test fun `크기 인자가 없는 쪽이 있으면 세션을 유지하지 않는다`() {
        assertEquals(SessionResize.Change.Reopen, SessionResize.between(spec(), spec("widthDp" to "700", "heightDp" to "780")))
        assertEquals(SessionResize.Change.Reopen, SessionResize.between(spec("widthDp" to "700", "heightDp" to "780"), spec()))
        assertEquals(SessionResize.Change.Reopen, SessionResize.between(spec("widthDp" to "700"), spec("widthDp" to "800")))
    }

    @Test fun `기기 · 앱 인셋이 있거나 시스템 UI 를 켜고 끄거나 크기 밖의 인자가 바뀌면 세션을 유지하지 않는다`() {
        val narrow = spec("widthDp" to "360", "heightDp" to "780")
        assertEquals(SessionResize.Change.Reopen, SessionResize.between(narrow, spec("widthDp" to "700", "heightDp" to "780", "device" to "spec:width=1080px,height=2340px,dpi=480")))
        assertEquals(SessionResize.Change.Reopen, SessionResize.between(narrow, bars(ScreenSize.Dp(700, 780))))
        assertEquals(SessionResize.Change.Reopen, SessionResize.between(narrow, spec("widthDp" to "700", "heightDp" to "780", "uiMode" to "32")))
        assertEquals(SessionResize.Change.Reopen, SessionResize.between(narrow, spec("widthDp" to "700", "heightDp" to "780").copy(appInsets = AppInsets.NONE)))
    }

    @Test fun `시스템 UI 를 켠 dp 크기끼리는 밀도가 같으면 세션을 유지한다`() {
        assertEquals(SessionResize.Change.InPlace(900, 700), SessionResize.between(bars(ScreenSize.Dp(320, 640)), bars(ScreenSize.Dp(900, 700))))
        assertEquals(SessionResize.Change.InPlace(673, 841), SessionResize.between(bars(ScreenSize.Dp(900, 700)), bars(ScreenSize.Dp(673, 841))))
        assertEquals(SessionResize.Change.Same, SessionResize.between(bars(ScreenSize.Dp(320, 640)), bars(ScreenSize.Dp(320, 640)).copy(previewId = "card")))
    }

    @Test fun `시스템 UI 를 켠 채 밀도가 바뀌거나 기기 자세로 가면 다시 연다`() {
        val dense = ScreenSize.Dp(900, 700).applyTo(spec("showSystemUi" to "true", "device" to "spec:width=1080px,height=2400px,dpi=480"))
        assertEquals(SessionResize.Change.Reopen, SessionResize.between(bars(ScreenSize.Dp(320, 640)), dense))
        assertEquals(SessionResize.Change.Reopen, SessionResize.between(bars(ScreenSize.Dp(320, 640)), ScreenSize.Device(DeviceModel.GALAXY_S26).applyTo(spec("showSystemUi" to "true"))))
    }

    @Test fun `같은 스펙이면 바꿀 것이 없다`() {
        assertEquals(SessionResize.Change.Same, SessionResize.between(spec("widthDp" to "360", "heightDp" to "780"), spec("widthDp" to "360", "heightDp" to "780")))
    }
}
