package prevue.infrastructure.render

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import prevue.infrastructure.render.PreviewProbe.Presence
import prevue.infrastructure.render.RenderVerdict.Blank

class PreviewProbeTest {
    private val probe = PreviewProbe(javaClass.classLoader)
    private val owner = StubPreviews::class.java.name

    @Test fun `클래스는 있는데 메서드가 없으면 메서드 없음이다`() {
        assertEquals(Presence.NO_METHOD, probe.presence("$owner.addedLater"))
    }

    @Test fun `메서드를 보지 않으면 클래스만 판정한다`() {
        assertEquals(Presence.FOUND, probe.presence("$owner.addedLater", checkMethod = false))
        assertEquals(Presence.NO_CLASS, probe.presence("missing.NowhereKt.Preview", checkMethod = false))
    }

    @Test fun `맹글링된 이름과 상위 클래스의 메서드도 찾았다`() {
        assertEquals(Presence.FOUND, probe.presence("$owner.mangled"))
        assertEquals(Presence.FOUND, probe.presence("$owner.inherited"))
    }

    @Test fun `성공했는데 트리가 비면 빈 그림이다`() {
        assertEquals(Blank.EMPTY_TREE, RenderVerdict.blank(Presence.FOUND, succeeded = true, treeEmpty = true))
    }

    @Test fun `실패한 렌더의 빈 트리나 트리가 있는 성공은 빈 그림이 아니다`() {
        assertEquals(null, RenderVerdict.blank(Presence.FOUND, succeeded = false, treeEmpty = true))
        assertEquals(null, RenderVerdict.blank(Presence.FOUND, succeeded = true, treeEmpty = false))
    }

    @Suppress("unused")
    private open class BasePreviews {
        fun inherited() {}
    }

    @Suppress("unused")
    private class StubPreviews : BasePreviews() {
        @JvmName("mangled-1a2b")
        fun mangled() {}
    }
}
