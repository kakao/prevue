package prevue.infrastructure.controller.cli

import java.io.File
import java.io.IOException
import java.nio.channels.Channels
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.SecureDirectoryStream
import java.nio.file.StandardOpenOption.CREATE_NEW
import java.nio.file.StandardOpenOption.READ
import java.nio.file.StandardOpenOption.WRITE
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.attribute.BasicFileAttributeView
import java.nio.file.attribute.FileTime
import prevue.application.port.Clock
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import prevue.application.lang.runCatchingCancellable
import prevue.infrastructure.json.Json
import prevue.infrastructure.json.string
import prevue.infrastructure.json.strings

internal class FileCommands(
    private val root: File,
    private val home: Path,
    private val port: Int,
    private val endpoint: CliEndpoint,
    private val clock: Clock,
) {
    private val project = root.canonicalFile.toPath()
    private val projectKey = project.toString().replace('/', '_').removePrefix("_")
    private val folder = home.resolve("agy").resolve(MessageDigest.getInstance("SHA-256")
        .digest(project.toString().toByteArray()).joinToString("") { "%02x".format(it) })
    private val ticket = "$port-${UUID.randomUUID()}"
    private val registration = Path.of("daemon-$ticket")
    private val pattern = Regex("request-$ticket-([a-f0-9]{32})")
    private val recent = home.resolve("daemons").resolve("recent-$projectKey")

    fun start(scope: CoroutineScope, activity: () -> Unit): Job? {
        if (!Files.isDirectory(folder, NOFOLLOW_LINKS)) return null
        return scope.launch {
            try {
                Files.newDirectoryStream(folder.parent).use { parent ->
                    if (parent is SecureDirectoryStream<Path>) {
                        val staging = Files.createTempDirectory(folder.parent, ".processing-")
                        try {
                            parent.newDirectoryStream(staging.fileName, NOFOLLOW_LINKS).use { privateDir ->
                                parent.newDirectoryStream(folder.fileName, NOFOLLOW_LINKS).use { serve(it, privateDir, activity) }
                            }
                        } finally {
                            Files.deleteIfExists(staging)
                        }
                    }
                }
            } catch (_: IOException) {
                return@launch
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
                            if (runCatching { dir.move(request, privateDir, request) }.isSuccess) {
                                val body = try { runCatching { readRequest(privateDir, request) } }
                                    finally { runCatching { privateDir.deleteFile(request) } }
                                active += launch { runCatchingCancellable { answer(dir, exchange, body, activity) } }
                            }
                        }
                    }
                    delay(50)
                }
            }
        } finally {
            active.forEach { it.cancel() }
            runCatching { dir.deleteFile(registration) }
        }
    }

    private fun discardExpired(dir: SecureDirectoryStream<Path>, now: Long) {
        val oldExchange = Regex("(?:daemon|request|response)-$port-[a-f0-9-]{36}(?:-[a-f0-9]{32})?")
        dir.newDirectoryStream(Path.of("."), NOFOLLOW_LINKS).use { listing ->
            for (entry in listing) {
                val path = entry.fileName
                if (oldExchange.matches(path.toString())) {
                    runCatching {
                        val attributes = dir.getFileAttributeView(path, BasicFileAttributeView::class.java, NOFOLLOW_LINKS).readAttributes()
                        if (now - attributes.lastModifiedTime().toMillis() > 180_000) dir.deleteFile(path)
                    }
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
            val operation = request.getOrThrow().string("operation").orEmpty()
            val body = projectBody(operation, request.getOrThrow()["body"].asObject())
            activity()
            endpoint.repositoryCommand(operation, body).also {
                if (operation == "show" && it.code == 200) updateRecent()
            }
        }.getOrElse { CliReply(422, mapOf("ok" to false, "error" to (it.message ?: "Invalid preview request"))) }
        val latest = runCatching { Files.readString(recent).trim().toIntOrNull() }.getOrNull()
        dir.publish(Path.of("response-$ticket-$exchange"), mapOf("code" to reply.code, "body" to reply.body, "recent" to latest))
    }

    private fun updateRecent() {
        runCatching {
            val temp = Files.createTempFile(recent.parent, ".prevue-recent-", null)
            try {
                Files.writeString(temp, port.toString())
                Files.move(temp, recent, ATOMIC_MOVE, REPLACE_EXISTING)
            } finally {
                Files.deleteIfExists(temp)
            }
        }
    }

    private fun projectBody(operation: String, body: Map<String, Any?>): Map<String, Any?> = when (operation) {
        "status" -> emptyMap()
        "show" -> {
            val target = requireNotNull(body.string("target"))
            require(target.length <= 4096)
            val file = target.substringBefore('#')
            if (File(file).isAbsolute || '/' in file || file.endsWith(".kt")) {
                body + ("target" to (projectFile(file) + target.removePrefix(file)))
            } else {
                body
            }
        }
        "wait" -> {
            val timeout = (body["timeoutMs"] as? Number)?.toLong()
            require(timeout != null && timeout in 0L..110_000L)
            body + ("files" to body.strings("files").map(::projectFile))
        }
        else -> error("Unknown preview command")
    }

    private fun projectFile(value: String): String {
        val file = project.resolve(value).toFile().canonicalFile.toPath()
        require(file.startsWith(project) && file.toString().endsWith(".kt")) { "The preview file must be inside this project" }
        return file.toString()
    }

}

private const val MAX_IN_FLIGHT = 16
private const val MAX_REQUEST_BYTES = 64 * 1024

private fun readRequest(dir: SecureDirectoryStream<Path>, path: Path): Map<String, Any?> {
    val attributes = dir.getFileAttributeView(path, BasicFileAttributeView::class.java, NOFOLLOW_LINKS).readAttributes()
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
        runCatching { deleteFile(temporary) }
    }
}
