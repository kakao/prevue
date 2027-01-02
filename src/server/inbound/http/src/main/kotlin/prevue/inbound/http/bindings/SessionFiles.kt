package prevue.inbound.http.bindings

import java.io.File
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.attribute.AclEntryType
import java.nio.file.attribute.AclFileAttributeView
import java.nio.file.attribute.PosixFileAttributeView
import java.nio.file.attribute.PosixFilePermissions
import prevue.common.MonotonicClock
import prevue.inbound.http.controller.http.RequestAuth

internal fun requireSessionPath(path: Path, uid: Int, directory: Boolean) {
    val attributes = Files.readAttributes(path, "unix:uid,mode,isDirectory,isRegularFile", NOFOLLOW_LINKS)
    require(attributes["uid"] == uid)
    require(attributes[if (directory) "isDirectory" else "isRegularFile"] == true)
    val permissions = (attributes.getValue("mode") as Int) and "7777".toInt(8)
    require(permissions == (if (directory) "700" else "600").toInt(8))
}

public class SessionFiles(private val directory: File, private val port: Int, clock: MonotonicClock) {
    private val permissions = PosixFilePermissions.fromString("rw-------")
    private val path = directory.toPath()
    private val posix = Files.getFileStore(path).supportsFileAttributeView(PosixFileAttributeView::class.java)
    private val uid = if (posix) {
        val unix = Class.forName("com.sun.security.auth.module.UnixSystem")
        (unix.getMethod("getUid").invoke(unix.getConstructor().newInstance()) as Long).toInt()
    } else null
    private val auth: RequestAuth

    init {
        require(directory.name.matches(Regex("$port-[a-f0-9]{32}")))
        if (uid != null) {
            requireSessionPath(path, uid, directory = true)
        } else {
            require(Files.isDirectory(path, NOFOLLOW_LINKS))
            requirePrivateAcl(path.parent)
            requirePrivateAcl(path)
        }
        auth = RequestAuth(secret("agent"), secret("viewer"), clock)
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
        if (uid != null) {
            requireSessionPath(file, uid, directory = false)
        } else {
            require(Files.isRegularFile(file, NOFOLLOW_LINKS))
            requirePrivateAcl(file)
        }
        return Files.newInputStream(file, NOFOLLOW_LINKS).bufferedReader().use { it.readText() }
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
            val target = parent.resolve(port.toString())
            if (posix) Files.move(temporary, target, ATOMIC_MOVE, REPLACE_EXISTING)
            else replaceWindowsSessionFile(temporary, target)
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
