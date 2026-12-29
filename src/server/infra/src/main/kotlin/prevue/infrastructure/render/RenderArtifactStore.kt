package prevue.infrastructure.render

import prevue.application.domain.rule.Thumbnails
import prevue.application.domain.model.RenderArtifact
import prevue.application.domain.model.RenderOutput
import prevue.application.lang.MonotonicClock
import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import javax.imageio.ImageIO
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.SendChannel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import prevue.application.lang.PrevueDispatchers
import prevue.application.port.PendingRender
import prevue.application.port.RenderFiles
import prevue.infrastructure.json.Json

internal fun pruneOut(dir: File, maxBytes: Long, keep: () -> Set<String>) {
    var total = dir.listFiles().orEmpty().sumOf { it.length() }
    if (total <= maxBytes) return
    val kept = keep()
    dir.listFiles().orEmpty().filter { it.isFile }
        .groupBy { it.name.removeSuffix(".png").removeSuffix(".thumb").removeSuffix(".viewinfo.json").removeSuffix("-0") }
        .filterKeys { it !in kept }
        .entries.sortedBy { (_, fs) -> fs.maxOf { it.lastModified() } }
        .forEach { (_, fs) ->
            if (total <= maxBytes) return
            fs.forEach { total -= it.length(); it.delete() }
        }
}

internal const val DEFAULT_OUT_MAX_MB = 64L
internal fun outMaxMb(env: String?): Long = env?.toLongOrNull() ?: DEFAULT_OUT_MAX_MB

internal class RenderArtifactStore(private val monotonic: MonotonicClock, val directory: File, dispatchers: PrevueDispatchers) {
    private val limit = MutableStateFlow(outMaxMb(System.getenv("PREVUE_OUT_MAX_MB")) * 1024 * 1024)
    var maxBytes: Long
        get() = limit.value
        set(value) { limit.value = value }
    private val keepIds = MutableStateFlow<() -> Set<String>> { emptySet() }
    val bytes: Long get() = directory.listFiles().orEmpty().sumOf { it.length() }

    private val lanes = List(3) { Channel<Write>(Channel.UNLIMITED) }
    private val drains = CoroutineScope(SupervisorJob() + dispatchers.io).let { scope ->
        lanes.mapIndexed { i, lane -> scope.launch(CoroutineName("prevue-writer-$i")) { for (w in lane) w.run() } }
    }

    private fun laneOf(previewId: String) = lanes[Math.floorMod(previewId.hashCode(), lanes.size)]

    fun imageFile(previewId: String) = File(directory, "$previewId-0.png")
    fun treeFile(previewId: String) = File(directory, "$previewId-0.viewinfo.json")
    fun thumbFile(previewId: String) = imageFile(previewId).thumbnailFile()
    fun thumbnail(previewId: String, width: Int, ok: Boolean = true): RenderArtifact? {
        if (!ok) return null
        return (if (width > Thumbnails.WIDTH) thumbFile(previewId) else imageFile(previewId)).artifact()
    }
    fun protect(keep: () -> Set<String>) { keepIds.value = keep }

    fun write(previewId: String, image: BufferedImage?, tree: Map<String, Any?>, failed: Boolean): Deferred<Map<String, Long>> {
        val queued = monotonic.nowNs()
        val png = imageFile(previewId)
        return laneOf(previewId).enqueue {
            buildMap {
                put("writeQueueMs", monotonic.elapsedMs(queued))
                var t = monotonic.nowNs()
                if (image != null && !failed) writePng(image, png) else if (failed) png.delete()
                put("pngMs", monotonic.elapsedMs(t)); t = monotonic.nowNs()
                if (image != null && !failed && image.width > Thumbnails.WIDTH) writePng(scaled(image), thumbFile(previewId))
                else if (image != null || failed) thumbFile(previewId).delete()
                put("thumbMs", monotonic.elapsedMs(t)); t = monotonic.nowNs()
                writeAtomic(treeFile(previewId), Json.str(tree).toByteArray())
                put("jsonMs", monotonic.elapsedMs(t)); t = monotonic.nowNs()
                pruneOut(directory, maxBytes, keepIds.value)
                put("pruneMs", monotonic.elapsedMs(t))
            }
        }
    }

    fun copyImage(out: RenderOutput, previewId: String): PendingRender {
        val writing = copyImage(out.preview.previewId, previewId)
        val copied = out.copy(preview = out.preview.copy(previewId = previewId), image = null, tree = null, thumbnail = null, phases = emptyMap())
        return PendingRender(copied) {
            RenderFiles(imageFile(previewId).artifact(), tree = null, thumbnail(previewId, out.width), writing.await())
        }
    }

    fun copyImage(fromId: String, toId: String): Deferred<Map<String, Long>> {
        val queued = monotonic.nowNs()
        return laneOf(fromId).enqueue {
            buildMap {
                put("writeQueueMs", monotonic.elapsedMs(queued))
                val t = monotonic.nowNs()
                val tmp = File(directory, ".${imageFile(toId).name}.copy.tmp")
                Files.copy(imageFile(fromId).toPath(), tmp.toPath(), REPLACE_EXISTING)
                Files.move(tmp.toPath(), imageFile(toId).toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
                copyThumb(fromId, toId)
                put("copyMs", monotonic.elapsedMs(t))
                pruneOut(directory, maxBytes, keepIds.value)
            }
        }
    }

    suspend fun awaitWrites() {
        lanes.map { it.enqueue { emptyMap() } }.awaitAll()
    }

    private class Write(val done: CompletableDeferred<Map<String, Long>>, val work: () -> Map<String, Long>) {
        fun run() {
            try { done.complete(work()) } catch (e: Throwable) { done.completeExceptionally(e) }
        }
    }

    private fun SendChannel<Write>.enqueue(work: () -> Map<String, Long>): Deferred<Map<String, Long>> {
        val w = Write(CompletableDeferred(), work)
        trySend(w).getOrThrow()
        return w.done
    }

    private fun writePng(image: BufferedImage, file: File) {
        val tmp = File(file.parentFile, ".${file.name}.tmp")
        ImageIO.write(image, "PNG", tmp)
        Files.move(tmp.toPath(), file.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
    }

    private fun copyThumb(fromId: String, toId: String) {
        val from = thumbFile(fromId)
        if (!from.isFile) {
            thumbFile(toId).delete()
            return
        }
        val staging = File(directory, ".${thumbFile(toId).name}.copy.tmp")
        Files.copy(from.toPath(), staging.toPath(), REPLACE_EXISTING)
        Files.move(staging.toPath(), thumbFile(toId).toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
    }

    private fun scaled(image: BufferedImage): BufferedImage {
        val out = BufferedImage(Thumbnails.WIDTH, Thumbnails.height(image.width, image.height), BufferedImage.TYPE_INT_ARGB)
        val painter = out.createGraphics()
        try {
            painter.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR)
            painter.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY)
            painter.drawImage(image, 0, 0, out.width, out.height, null)
        } finally {
            painter.dispose()
        }
        return out
    }

    private fun writeAtomic(file: File, bytes: ByteArray) {
        val tmp = File(file.parentFile, ".${file.name}.tmp")
        tmp.writeBytes(bytes)
        Files.move(tmp.toPath(), file.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
    }

    fun closeUnstarted() = lanes.forEach { it.close() }

    suspend fun close() {
        closeUnstarted()
        drains.joinAll()
    }
}

internal fun File.artifact() = RenderArtifact(absolutePath, name)

internal fun File.thumbnailFile() = File(parentFile, name.removeSuffix(".png") + ".thumb.png")
