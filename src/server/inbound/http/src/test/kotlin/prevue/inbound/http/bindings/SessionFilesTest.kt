package prevue.inbound.http.bindings

import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import prevue.common.MonotonicClock

class SessionFilesTest {
    @Test fun `두 키 모두 비공개 일반 파일이어야 하고 옛 이름으로 대체하지 않는다`(@TempDir root: Path) {
        val folder = Files.createDirectory(root.resolve("9876-" + "aa".repeat(16)))
        Files.setPosixFilePermissions(folder, PosixFilePermissions.fromString("rwx------"))
        val permissions = PosixFilePermissions.fromString("rw-------")
        val legacy = folder.resolve("cli")
        for (name in listOf("agent", "viewer", "cli")) {
            val path = Files.writeString(folder.resolve(name), (if (name == "viewer") "ab" else "cd").repeat(32))
            Files.setPosixFilePermissions(path, permissions)
        }
        fun start() = SessionFiles(folder.toFile(), 9876, MonotonicClock { 0L })
        start()
        for (name in listOf("agent", "viewer")) {
            val path = folder.resolve(name)
            Files.setPosixFilePermissions(path, PosixFilePermissions.fromString("rw-r--r--"))
            assertThrows(IllegalArgumentException::class.java) { start() }
            val saved = Files.move(path, folder.resolve("saved"))
            Files.createSymbolicLink(path, legacy)
            assertThrows(IllegalArgumentException::class.java) { start() }
            Files.delete(path)
            assertThrows(NoSuchFileException::class.java) { start() }
            Files.setPosixFilePermissions(Files.move(saved, path), permissions)
        }
    }

    @Test fun `소유자가 다른 세션 폴더와 키를 거부한다`(@TempDir folder: Path) {
        val key = Files.createFile(folder.resolve("agent"))
        val uid = Files.getAttribute(folder, "unix:uid") as Int
        for (path in listOf(folder, key)) {
            val directory = path == folder
            Files.setPosixFilePermissions(path, PosixFilePermissions.fromString(if (directory) "rwx------" else "rw-------"))
            requireSessionPath(path, uid, directory)
            assertThrows(IllegalArgumentException::class.java) { requireSessionPath(path, uid + 1, directory) }
        }
    }
}
