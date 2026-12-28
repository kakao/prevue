package prevue.infrastructure.bindings

import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.FileSystemException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING

private const val MAX_ATTEMPTS = 10
private const val RETRY_DELAY_MS = 30L

public fun replaceWindowsSessionFile(source: Path, target: Path) {
    repeat(MAX_ATTEMPTS) { attempt ->
        try {
            Files.move(source, target, ATOMIC_MOVE, REPLACE_EXISTING)
            return
        } catch (error: FileSystemException) {
            if (error is AtomicMoveNotSupportedException || attempt == MAX_ATTEMPTS - 1) throw error
            Thread.sleep(RETRY_DELAY_MS)
        }
    }
}
