package prevue.infrastructure.source

import prevue.application.domain.model.ModuleGraph
import prevue.application.domain.model.ModuleNode

import java.io.File
import java.nio.file.Files
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ModuleFilesTest {
    private val repo = "/r/pearl-kmp"
    private val app = ModuleNode(":app", listOf(File("$repo/app/src/main/kotlin").sourceRoot()), emptyList())
    private val pearl = ModuleNode(
        ":feature:pearl",
        listOf("commonMain", "androidMain", "jvmAndroidMain").map { File("$repo/feature/pearl/src/$it/kotlin").sourceRoot() },
        emptyList(), kmp = true,
    )

    @Test fun `KMP 모듈의 파일은 src 다음 칸이 소스 세트다`() {
        val graph = ModuleGraph(":app", listOf(pearl, app))
        assertEquals("commonMain", graph.sourceSetOf(File("$repo/feature/pearl/src/commonMain/kotlin/a/Screen.kt")))
        assertEquals("androidMain", graph.sourceSetOf(File("$repo/feature/pearl/src/androidMain/kotlin/a/Screen.kt")))
        assertEquals("jvmAndroidMain", graph.sourceSetOf(File("$repo/feature/pearl/src/jvmAndroidMain/kotlin/a/Screen.kt")))
    }

    @Test fun `Android 전용 모듈과 소스 루트 밖의 파일은 소스 세트가 없다`() {
        val graph = ModuleGraph(":app", listOf(pearl, app))
        assertNull(graph.sourceSetOf(File("$repo/app/src/main/kotlin/MainActivity.kt")))
        assertNull(graph.sourceSetOf(File("/elsewhere/Screen.kt")))
    }

    @Test fun `표준 배치가 아닌 루트는 위쪽 경로의 src 를 소스 세트로 읽지 않는다`() {
        val custom = ModuleNode(":feature:x", listOf(File("/Users/me/src/app/feature/x/shared/kotlin").sourceRoot()), emptyList(), kmp = true)
        val graph = ModuleGraph(":feature:x", listOf(custom))
        assertNull(graph.sourceSetOf(File("/Users/me/src/app/feature/x/shared/kotlin/a/Screen.kt")))
        assertEquals(":feature:x", graph.ownerOf(File("/Users/me/src/app/feature/x/shared/kotlin/a/Screen.kt")))
    }

    @Test fun `링크 경로 루트로 만든 그래프도 실제 경로의 파일을 품고 모듈을 가린다`() {
        val tempDir = Files.createTempDirectory("prevue-graph").toFile()
        try {
            val real = File(tempDir, "real/lib/src/main/kotlin").apply { mkdirs() }
            val resources = File(tempDir, "real/lib/src/main/res").apply { mkdirs() }
            val link = Files.createSymbolicLink(File(tempDir, "link").toPath(), File(tempDir, "real").toPath()).toFile()
            val graph = ModuleGraph(":app", listOf(
                ModuleNode(":lib", listOf(File(link, "lib/src/main/kotlin").sourceRoot()), emptyList(), resRoots = listOf(File(link, "lib/src/main/res").resourceRoot())),
                ModuleNode(":app", emptyList(), emptyList()),
            ))
            val source = File(real, "a/Screen.kt").canonicalFile
            assertTrue(graph.contains(source))
            assertEquals(":lib", graph.ownerOf(source))
            assertEquals(listOf(real.sourceRoot()), graph.roots)
            assertEquals(listOf(resources.resourceRoot()), graph.resRoots)
            assertFalse(graph.contains(File(tempDir, "other/Screen.kt").canonicalFile))
        } finally { File(tempDir, "link").delete(); tempDir.deleteRecursively() }
    }

    @Test fun `루트와 이름만 앞이 같은 형제 폴더는 품지 않는다`() {
        val graph = ModuleGraph(":app", listOf(app))
        assertFalse(graph.contains(File("$repo/app/src/main/kotlinx/A.kt")))
        assertTrue(graph.contains(File("$repo/app/src/main/kotlin/A.kt")))
    }
}
