package prevue.inbound.http.bindings

import com.sun.security.auth.module.UnixSystem
import java.io.File
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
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
    private val uid = UnixSystem().uid.toInt()
    private val permissions = PosixFilePermissions.fromString("rw-------")
    private val auth: RequestAuth

    init {
        require(directory.name.matches(Regex("$port-[a-f0-9]{32}")))
        requireSessionPath(directory.toPath(), uid, directory = true)
        auth = RequestAuth(secret("agent"), secret("viewer"), clock)
        File(directory, "owner").writeText(ProcessHandle.current().pid().toString())
        File(directory, "respawn").delete()
    }

    private fun secret(name: String): String {
        val file = directory.toPath().resolve(name)
        requireSessionPath(file, uid, directory = false)
        return Files.newInputStream(file, NOFOLLOW_LINKS).bufferedReader().use { it.readText() }
    }

    public fun publish() {
        val parent = directory.parentFile.toPath()
        val temporary = Files.createTempFile(parent, "session-", ".tmp", PosixFilePermissions.asFileAttribute(permissions))
        Files.writeString(temporary, directory.name)
        Files.move(temporary, parent.resolve(port.toString()), ATOMIC_MOVE, REPLACE_EXISTING)
    }

    public fun finish(restart: Boolean, respawn: Boolean) {
        if (restart) File(directory, "restart").writeText("restart")
        else if (respawn) File(directory, "respawn").writeText("respawn")
        else directory.deleteRecursively()
    }

    public fun hooks(log: (String) -> Unit, stop: (Boolean) -> Unit): EntryHooks =
        EntryHooks(port, auth, log, onRestart = { stop(true) }, onShutdown = { stop(false) })
}
