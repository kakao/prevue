package prevue.application.service

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import prevue.server.Sources

class ServiceAccessRuleTest {
    private val reference = Regex("""\bprevue\.application\.service\.(\w+|\*)""")

    private fun services(source: String) = reference.findAll(source).map { it.groupValues[1] }.toSet()

    @Test fun `HTTP 입력은 요청을 처리하는 서비스만 참조한다`() {
        val files = Sources.under(listOf(File("../inbound/http/src/main/kotlin")), "kt")
        assertEquals(
            setOf("WorkspaceStatus", "RenderWait", "PreviewCatalog", "Tabs", "Boards", "LivePreview", "HotReload", "GalleryCards"),
            files.values.flatMap(::services).toSet(),
        )
    }

    @Test fun `별칭과 전체 이름으로 참조한 내부 클래스와 전체 가져오기도 잡는다`() {
        val planted = """
            import prevue.application.service.Engine as Renderer
            import prevue.application.service.*
            class Input(private val workspace: prevue.application.service.Workspace)
        """
        assertEquals(setOf("Engine", "*", "Workspace"), services(planted))
    }
}
