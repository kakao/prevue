package prevue.infrastructure.bindings

import java.io.File
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.FileSystemException
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.attribute.AclEntryType
import java.nio.file.attribute.AclFileAttributeView
import java.nio.file.attribute.PosixFileAttributeView
import java.nio.file.attribute.PosixFilePermissions
import prevue.application.lang.MonotonicClock
import prevue.infrastructure.controller.http.RequestAuth

public fun replaceSessionFile(source: Path, target: Path, retrySharing: Boolean) {
    val attempts = if (retrySharing) 10 else 1
    repeat(attempts) { attempt ->
        try {
            Files.move(source, target, ATOMIC_MOVE, REPLACE_EXISTING)
            return
        } catch (error: FileSystemException) {
            if (error is AtomicMoveNotSupportedException || attempt == attempts - 1) throw error
            Thread.sleep(30)
        }
    }
}

public class SessionFiles(private val directory: File, private val port: Int, clock: MonotonicClock) {
    private val permissions = PosixFilePermissions.fromString("rw-------")
    private val path = directory.toPath()
    private val posix = Files.getFileStore(path).supportsFileAttributeView(PosixFileAttributeView::class.java)
    private val auth: RequestAuth

    init {
        require(directory.name.matches(Regex("$port-[a-f0-9]{32}")))
        require(Files.isDirectory(path, NOFOLLOW_LINKS))
        if (posix) {
            require(Files.getPosixFilePermissions(path) == PosixFilePermissions.fromString("rwx------"))
        } else {
            requirePrivateAcl(path.parent)
            requirePrivateAcl(path)
        }
        auth = RequestAuth(secret("cli"), secret("viewer"), clock)
        File(directory, "owner").writeText(ProcessHandle.current().pid().toString())
        File(directory, "respawn").delete()
    }

    private fun requirePrivateAcl(file: Path) {
        require(!Files.isSymbolicLink(file))
        val view = requireNotNull(Files.getFileAttributeView(file, AclFileAttributeView::class.java, NOFOLLOW_LINKS))
        val owner = Files.getOwner(path, NOFOLLOW_LINKS)
        require(view.owner == owner)
        require(view.acl.all { it.type() == AclEntryType.DENY || it.type() == AclEntryType.ALLOW && it.principal() == owner })
    }

    private fun secret(name: String): String {
        val file = path.resolve(name)
        if (posix) {
            require(Files.getPosixFilePermissions(file) == permissions)
        } else {
            require(Files.isRegularFile(file, NOFOLLOW_LINKS))
            requirePrivateAcl(file)
        }
        return Files.readString(file)
    }

    public fun publish() {
        val parent = path.parent
        val temporary = if (posix) {
            Files.createTempFile(parent, "session-", ".tmp", PosixFilePermissions.asFileAttribute(permissions))
        } else {
            Files.createTempFile(parent, "session-", ".tmp")
        }
        try {
            if (!posix) requirePrivateAcl(temporary)
            Files.writeString(temporary, directory.name)
            replaceSessionFile(temporary, parent.resolve(port.toString()), retrySharing = !posix)
        } finally {
            Files.deleteIfExists(temporary)
        }
    }

    public fun finish(restart: Boolean, respawn: Boolean) {
        if (restart) File(directory, "restart").writeText("restart")
        else if (respawn) File(directory, "respawn").writeText("respawn")
        else directory.deleteRecursively()
    }

    public fun hooks(log: (String) -> Unit, stop: (Boolean) -> Unit): EntryHooks =
        EntryHooks(port, auth, log, onRestart = { stop(true) }, onShutdown = { stop(false) })
}
