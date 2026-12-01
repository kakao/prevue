package prevue.infrastructure.controller.cli

import java.io.File
import java.io.IOException
import java.nio.channels.Channels
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.NoSuchFileException
import java.nio.file.SecureDirectoryStream
import java.nio.file.StandardOpenOption.CREATE_NEW
import java.nio.file.StandardOpenOption.READ
import java.nio.file.StandardOpenOption.WRITE
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.attribute.BasicFileAttributeView
import java.nio.file.attribute.FileTime
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.withContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import prevue.application.lang.runCatchingCancellable
import prevue.application.port.Clock
import prevue.application.port.PrevueDispatchers
import prevue.infrastructure.controller.http.EntryLog
import prevue.infrastructure.json.Json
import prevue.infrastructure.json.string
import prevue.infrastructure.json.strings

internal class FileCommands(
    root: File?,
    home: Path,
    private val port: Int,
    private val endpoint: CliEndpoint,
    private val clock: Clock,
    private val dispatchers: PrevueDispatchers,
    private val log: EntryLog,
) {
    private val project = root?.canonicalFile?.toPath()
    private val folder = project?.let {
        val hash = MessageDigest.getInstance("SHA-256").digest(it.toString().encodeToByteArray())
        home.resolve("agy").resolve(hash.joinToString("") { byte -> "%02x".format(byte) })
    }
    private val ticket = "$port-${UUID.randomUUID()}"
    private val registration = Path.of("daemon-$ticket")
    private val pattern = Regex("request-$ticket-([a-f0-9]{32})")
    private val expiredName = Regex("(?:daemon|request|response)-$port-[a-f0-9-]{36}(?:-[a-f0-9]{32})?")
    private val recent = project?.let {
        val key = it.toString().replace('/', '_').removePrefix("_")
        home.resolve("daemons").resolve("recent-$key")
    }

    fun start(scope: CoroutineScope, activity: () -> Unit): Job? {
        val mailbox = folder?.takeIf { Files.isDirectory(it, NOFOLLOW_LINKS) } ?: return null
        return scope.launch(dispatchers.io) {
            try {
                Files.newDirectoryStream(mailbox.parent).use { parent ->
                    if (parent is SecureDirectoryStream<Path>) {
                        val staging = Files.createTempDirectory(mailbox.parent, ".processing-")
                        try {
                            parent.newDirectoryStream(staging.fileName, NOFOLLOW_LINKS).use { privateDir ->
                                parent.newDirectoryStream(mailbox.fileName, NOFOLLOW_LINKS).use { serve(it, privateDir, activity) }
                            }
                        } finally {
                            Files.deleteIfExists(staging)
                        }
                    }
                }
            } catch (error: IOException) {
                log("agy 파일 요청을 받을 수 없다: $error")
            }
        }
    }

    private suspend fun CoroutineScope.serve(
        dir: SecureDirectoryStream<Path>,
        privateDir: SecureDirectoryStream<Path>,
        activity: () -> Unit,
    ) {
        val active = mutableListOf<Job>()
        try {
            dir.publish(registration, emptyMap())
            while (isActive) {
                val now = clock.nowMs()
                dir.getFileAttributeView(registration, BasicFileAttributeView::class.java, NOFOLLOW_LINKS)
                    .setTimes(FileTime.fromMillis(now), null, null)
                discardExpired(dir, now)
                repeat(10) {
                    active.removeAll { it.isCompleted }
                    val available = MAX_IN_FLIGHT - active.size
                    dir.newDirectoryStream(Path.of("."), NOFOLLOW_LINKS).use { listing ->
                        listing.asSequence().mapNotNull { pattern.matchEntire(it.fileName.toString()) }.take(available).forEach { match ->
                            val exchange = match.groupValues[1]
                            val request = Path.of(match.value)
                            if (claim(dir, privateDir, request)) {
                                val body = try { runCatchingCancellable { readRequest(privateDir, request) } }
                                    finally { privateDir.removeFile(request) }
                                active += launch {
                                    try { answer(dir, exchange, body, activity) }
                                    catch (error: IOException) { log("agy 요청에 답할 수 없다: $error") }
                                }
                            }
                        }
                    }
                    delay(50)
                }
            }
        } finally {
            dir.removeFile(registration)
            active.forEach { it.cancel() }
            withContext(NonCancellable) { active.joinAll() }
        }
    }

    private fun discardExpired(dir: SecureDirectoryStream<Path>, now: Long) {
        dir.newDirectoryStream(Path.of("."), NOFOLLOW_LINKS).use { listing ->
            for (entry in listing) {
                val path = entry.fileName
                if (!expiredName.matches(path.toString())) continue
                try {
                    val attributes = dir.attributes(path)
                    if (attributes.isRegularFile && now - attributes.lastModifiedTime().toMillis() > 180_000) dir.removeFile(path)
                } catch (_: NoSuchFileException) {
                    continue
                }
            }
        }
    }

    private suspend fun answer(
        dir: SecureDirectoryStream<Path>,
        exchange: String,
        request: Result<Map<String, Any?>>,
        activity: () -> Unit,
    ) {
        val reply = runCatchingCancellable {
            val received = request.getOrThrow()
            val operation = received.string("operation").orEmpty()
            val body = projectBody(operation, received["body"].asObject())
            if (operation != "identify") activity()
            endpoint.repositoryCommand(operation, body, ::canonicalProjectFile).also {
                if (operation == "show" && it.code == 200) updateRecent()
            }
        }.getOrElse { CliReply(422, mapOf("ok" to false, "error" to (it.message ?: "Invalid preview request"))) }
        val latest = recent?.let {
            try { Files.readString(it).trim().toIntOrNull() }
            catch (_: IOException) { null }
        }
        dir.publish(Path.of("response-$ticket-$exchange"), mapOf("code" to reply.code, "body" to reply.body, "recent" to latest))
    }

    private fun updateRecent() {
        val record = recent ?: return
        try {
            val temp = Files.createTempFile(record.parent, ".prevue-recent-", null)
            try {
                Files.writeString(temp, port.toString())
                Files.move(temp, record, ATOMIC_MOVE, REPLACE_EXISTING)
            } finally {
                Files.deleteIfExists(temp)
            }
        } catch (error: IOException) {
            log("최근 agy 데몬을 기록할 수 없다: $error")
        }
    }

    private fun projectBody(operation: String, body: Map<String, Any?>): Map<String, Any?> = when (operation) {
        "identify", "status" -> emptyMap()
        "show" -> {
            val target = requireNotNull(body.string("target"))
            require(target.length <= 4096)
            if (File(target).isAbsolute || '/' in target || target.endsWith(".kt")) {
                body + ("target" to projectFile(target))
            } else {
                body
            }
        }
        "wait" -> {
            val timeout = (body["timeoutMs"] as? Number)?.toLong()
            require(timeout != null && timeout in 0L..110_000L)
            body + ("files" to body.strings("files").map(::projectFile))
        }
        else -> error("Unknown preview command: $operation")
    }

    private fun projectFile(value: String): String {
        val source = requireNotNull(project).resolve(value).toFile()
        return requireNotNull(canonicalProjectFile(source)) { "The preview file must be inside this project" }.path
    }

    private fun canonicalProjectFile(file: File): File? =
        file.canonicalFile.takeIf { it.extension == "kt" && it.toPath().startsWith(requireNotNull(project)) }
}

private const val MAX_IN_FLIGHT = 16
private const val MAX_REQUEST_BYTES = 64 * 1024

private fun readRequest(dir: SecureDirectoryStream<Path>, path: Path): Map<String, Any?> {
    val attributes = dir.attributes(path)
    require(attributes.isRegularFile && attributes.size() <= MAX_REQUEST_BYTES)
    val data = Channels.newInputStream(dir.newByteChannel(path, setOf(READ, NOFOLLOW_LINKS))).use { it.readNBytes(MAX_REQUEST_BYTES + 1) }
    require(data.size <= MAX_REQUEST_BYTES)
    return Json.parse(data.decodeToString()).asObject()
}

@Suppress("UNCHECKED_CAST")
private fun Any?.asObject(): Map<String, Any?> = this as? Map<String, Any?> ?: error("A JSON object is required")

private fun SecureDirectoryStream<Path>.publish(path: Path, value: Map<String, Any?>) {
    val temporary = Path.of(".write-${UUID.randomUUID()}")
    try {
        Channels.newOutputStream(newByteChannel(temporary, setOf(WRITE, CREATE_NEW, NOFOLLOW_LINKS))).use {
            it.write(Json.str(value).encodeToByteArray())
        }
        move(temporary, this, path)
    } finally {
        removeFile(temporary)
    }
}

private fun claim(
    from: SecureDirectoryStream<Path>,
    to: SecureDirectoryStream<Path>,
    file: Path,
): Boolean = try {
    if (!from.attributes(file).isRegularFile) false
    else {
        from.move(file, to, file)
        true
    }
} catch (_: NoSuchFileException) {
    false
}

private fun SecureDirectoryStream<Path>.attributes(path: Path) =
    getFileAttributeView(path, BasicFileAttributeView::class.java, NOFOLLOW_LINKS).readAttributes()

private fun SecureDirectoryStream<Path>.removeFile(path: Path) {
    try { deleteFile(path) }
    catch (_: NoSuchFileException) { return }
}
