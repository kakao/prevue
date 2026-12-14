package prevue.infrastructure.controller.browser

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PresenterShapeTest {
    private val presenter = prevue.daemon.Sources.file("prevue/infrastructure/controller/browser/BrowserPresenter.kt")

    @Test fun `Presenter의 가변 필드는 뷰어 사정뿐이다`() {
        assertTrue(presenter.isFile, "본체를 못 찾았다 — 작업 디렉터리: ${File("").absolutePath}")
        assertEquals(emptyList<String>(), Shape.copies(presenter.readText()))
    }

    @Test fun `BrowserMemo는 없다`() {
        val users = prevue.daemon.Sources.daemon().filterValues { "BrowserMemo" in it }.keys.toList()
        assertEquals(emptyList<String>(), users)
    }

    @Test fun `일부러 넣은 사본을 잡는다`() {
        assertEquals(listOf("progress", "lastShown", "streaming"), Shape.copies("    private var progress: String? = null\n    private var lastShown: LastResult? = null\n    private var streaming = false\n"))
    }
}

object Shape {
    private val COPIES = setOf(
        "progress", "compiling", "cardRepair", "lastShown", "lastBy", "lastAt", "renderStamp",
        "coldMs", "cold", "boardFill", "lines", "frameStats", "lastFailureNote", "drawnAt", "streaming",
    )
    private val field = Regex("""^\s*private\s+var\s+(\w+)""", RegexOption.MULTILINE)

    fun copies(text: String): List<String> = field.findAll(text).map { it.groupValues[1] }.filter { it in COPIES }.toList()
}
