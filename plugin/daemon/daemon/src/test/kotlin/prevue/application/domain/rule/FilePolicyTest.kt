package prevue.application.domain.rule

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import prevue.application.domain.model.FileMatch

class FilePolicyTest {
    @Test fun `모듈 소스 루트 안쪽을 먼저 보고 거기서도 갈리면 묻는다`() {
        val roots = listOf("/r/app/src")
        assertEquals(FileMatch.Unknown, FilePolicy.match(emptyList(), roots))
        assertEquals(FileMatch.Path("/r/lib/A.kt"), FilePolicy.match(listOf("/r/lib/A.kt"), roots))
        assertEquals(FileMatch.Path("/r/app/src/A.kt"), FilePolicy.match(listOf("/r/lib/A.kt", "/r/app/src/A.kt"), roots))
        assertEquals(FileMatch.Ambiguous(listOf("/r/a/A.kt", "/r/b/A.kt")), FilePolicy.match(listOf("/r/a/A.kt", "/r/b/A.kt"), roots))
        assertEquals(FileMatch.Path("/r/app/src/A.kt"), FilePolicy.match(listOf("/r/app/srcx/A.kt", "/r/app/src/A.kt"), roots))
    }
}
