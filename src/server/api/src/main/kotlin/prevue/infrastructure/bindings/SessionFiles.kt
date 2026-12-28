package prevue.infrastructure.bindings

import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.attribute.PosixFilePermissions
import prevue.application.lang.MonotonicClock
import prevue.infrastructure.controller.http.RequestAuth

public class SessionFiles(private val directory: File, private val port: Int, clock: MonotonicClock) {
    private val permissions = PosixFilePermissions.fromString("rw-------")
    private val auth: RequestAuth

    init {
        require(directory.name.matches(Regex("$port-[a-f0-9]{32}")))
        require(Files.getPosixFilePermissions(directory.toPath()) == PosixFilePermissions.fromString("rwx------"))
        auth = RequestAuth(secret("cli"), secret("viewer"), clock)
        File(directory, "owner").writeText(ProcessHandle.current().pid().toString())
        File(directory, "respawn").delete()
    }

    private fun secret(name: String): String {
        val file = File(directory, name)
        require(Files.getPosixFilePermissions(file.toPath()) == permissions)
        return file.readText()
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
