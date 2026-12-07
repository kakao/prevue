package prevue.application.domain.rule

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import prevue.application.domain.model.AppInsets
import prevue.application.domain.model.PreviewSpec

class SessionResizeTest {
    private fun spec(vararg params: Pair<String, String>) = PreviewSpec("demo.Card", "card", mapOf(*params), null, 0)

    @Test fun `둘 다 정해진 dp이고 크기만 다르면 갈 크기를 낸다`() {
        val dp = SessionResize.between(spec("widthDp" to "360", "heightDp" to "780"), spec("widthDp" to "700", "heightDp" to "780"))
        assertEquals(SessionResize.Dp(700, 780), dp)
    }

    @Test fun `크기 인자가 없는 쪽이 있으면 세션을 유지하지 않는다`() {
        assertNull(SessionResize.between(spec(), spec("widthDp" to "700", "heightDp" to "780")))
        assertNull(SessionResize.between(spec("widthDp" to "700", "heightDp" to "780"), spec()))
        assertNull(SessionResize.between(spec("widthDp" to "700"), spec("widthDp" to "800")))
    }

    @Test fun `기기 · 시스템 바 · 앱 인셋이 있거나 크기 밖의 인자가 바뀌면 세션을 유지하지 않는다`() {
        val narrow = spec("widthDp" to "360", "heightDp" to "780")
        assertNull(SessionResize.between(narrow, spec("widthDp" to "700", "heightDp" to "780", "device" to "spec:width=1080px,height=2340px,dpi=480")))
        assertNull(SessionResize.between(narrow, spec("widthDp" to "700", "heightDp" to "780", "showSystemUi" to "true")))
        assertNull(SessionResize.between(narrow, spec("widthDp" to "700", "heightDp" to "780", "uiMode" to "32")))
        assertNull(SessionResize.between(narrow, spec("widthDp" to "700", "heightDp" to "780").copy(appInsets = AppInsets.NONE)))
    }

    @Test fun `같은 크기면 낼 것이 없다`() {
        assertNull(SessionResize.between(spec("widthDp" to "360", "heightDp" to "780"), spec("widthDp" to "360", "heightDp" to "780")))
    }
}
