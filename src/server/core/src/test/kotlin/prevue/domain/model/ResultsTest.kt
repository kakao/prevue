package prevue.domain.model

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ResultsTest {
    private val preview = PreviewSpec("com.x.A", "A", emptyMap(), null, 0)
    private val stale = mapOf("resources" to StaleReason(listOf("icon.png"), Verbatim("icon"), Verbatim("build"), "", missesSave = true))

    @Test fun `일반 결과와 정착 결과는 그림 성공과 저장 미반영을 함께 유지한다`() {
        val out = RenderOutput(
            true, preview, RenderArtifact("/A.png", "A.png"), RenderArtifact("/A.json", "A.json"),
            1, 1, 1, 1, "SUCCESS", null, null, false,
        )
        val shot = Shot(out, null, 2, "viewer", 7)
        for (result in listOf<LastResult>(ShowResult(shot, stale), Settled(shot, stale, emptyMap()))) {
            assertTrue(result.ok)
            assertEquals(out.image, result.image)
            assertEquals(out.tree, result.tree)
            assertTrue(WaitResult.Single(result, 1).stale.missesSave)
        }
    }

    @Test fun `그리기 전 컴파일 실패에는 그림과 트리가 없다`() {
        val compile = CompileResult(false, "ERROR", "unresolved", 1, emptyList())
        val failed: LastResult = ReloadResult.CompileFailed(preview, compile, emptyMap(), 1, "save", null)
        assertFalse(failed is ShotResult)
        assertFalse(failed.ok)
        assertNull(failed.image)
        assertNull(failed.tree)
    }
}
