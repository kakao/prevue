package prevue.infrastructure.render

import com.android.ide.common.rendering.api.RecyclableImage
import com.android.ide.common.rendering.api.Result
import com.android.tools.rendering.RenderLogger
import com.android.tools.rendering.RenderResult
import com.android.tools.rendering.RenderResultStats
import com.google.common.collect.ImmutableList
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.FailureKind
import java.awt.Dimension
import java.awt.image.BufferedImage
import java.lang.reflect.Proxy

class RenderVerdictEmptyImageTest {
    private inline fun <reified T> stub(): T = Proxy.newProxyInstance(T::class.java.classLoader, arrayOf(T::class.java)) { _, _, _ -> null } as T

    private fun verdict(width: Int, height: Int, logger: RenderLogger = RenderLogger(), treeEmpty: Boolean = false, drewNothing: Boolean = treeEmpty): RenderVerdict {
        val result = RenderResult(
            { null }, stub(), stub(), logger, null, false, Result.Status.SUCCESS.createResult(), ImmutableList.of(), ImmutableList.of(),
            RecyclableImage.create(BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB)), emptyMap(), emptyMap(), null, Dimension(width, height),
            RenderResultStats(0, 0, 0, 0, 0, 0),
        )
        return RenderVerdict.of(PreviewSpec("com.x.AKt.A", "A", emptyMap(), null, 0), result, logger, PreviewProbe(null), treeEmpty, drewNothing)
    }

    @Test fun `한 변이 1px 이하인 그림은 성공한 렌더여도 실패다 — 미리 그린 칸과 카드에 0 크기가 닿지 않게 하는 문이다`() {
        assertEquals(FailureKind.EXCEPTION, verdict(1, 100).failure)
        assertEquals(FailureKind.EXCEPTION, verdict(100, 1).failure)
        assertNull(verdict(2, 2).failure)
    }

    @Test fun `성공으로 돌아온 렌더도 컴포지션 오류가 남고 그린 노드가 없으면 실패다`() {
        val logger = RenderLogger().apply { error("CompositionError", "Exception raised during rendering", IllegalStateException("boom"), null, null) }
        val failed = verdict(100, 100, logger, treeEmpty = true)
        assertEquals(FailureKind.EXCEPTION, failed.failure)
        assertTrue("boom" in failed.message!!.text, failed.message!!.text)
        assertEquals(FailureKind.EXCEPTION, verdict(100, 100, logger, drewNothing = true).failure, "트리를 쓰지 않는 옆 그림도 실패다")
        assertNull(verdict(100, 100, logger).failure)
        assertNull(verdict(100, 100, drewNothing = true).failure)
    }
}
