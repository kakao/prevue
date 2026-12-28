package prevue.infrastructure.source

import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import prevue.application.domain.model.FileMatch

class FilePolicyTest {
    @Test fun `모듈 소스 루트 안쪽을 먼저 보고 거기서도 갈리면 묻는다`() {
        val root = Path.of("r", "app", "src").toAbsolutePath()
        val roots = listOf(root)
        val nearby = root.resolve("A.kt").toString()
        val elsewhere = root.resolveSibling("lib").resolve("A.kt").toString()
        val sibling = root.resolveSibling("srcx").resolve("A.kt").toString()
        assertEquals(FileMatch.Unknown, FilePolicy.match(emptyList(), roots))
        assertEquals(FileMatch.Path(elsewhere), FilePolicy.match(listOf(elsewhere), roots))
        assertEquals(FileMatch.Path(nearby), FilePolicy.match(listOf(elsewhere, nearby), roots))
        assertEquals(FileMatch.Ambiguous(listOf(elsewhere, sibling)), FilePolicy.match(listOf(elsewhere, sibling), roots))
        assertEquals(FileMatch.Path(nearby), FilePolicy.match(listOf(sibling, nearby), roots))
    }
}
