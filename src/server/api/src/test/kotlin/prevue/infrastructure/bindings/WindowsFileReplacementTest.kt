package prevue.infrastructure.bindings

import java.nio.file.Files
import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledOnOs
import org.junit.jupiter.api.condition.OS
import org.junit.jupiter.api.io.TempDir

@EnabledOnOs(OS.WINDOWS)
class WindowsFileReplacementTest {
    @TempDir lateinit var directory: Path

    @Test fun `세션을 읽는 동안 교체하면 기존 핸들은 이전 세션을 새 핸들은 새 세션을 읽는다`() {
        val target = directory.resolve("세션 기록")
        val source = Files.writeString(directory.resolve("session.tmp"), "previous")
        replaceWindowsSessionFile(source, target)
        Files.newBufferedReader(target).use { reader ->
            Files.writeString(source, "current")
            replaceWindowsSessionFile(source, target)
            assertEquals("previous", reader.readText())
            assertEquals("current", Files.readString(target))
            assertFalse(Files.exists(source))
        }
    }
}
