package prevue.infrastructure.render

import java.io.File
import prevue.application.lang.MonotonicClock
import com.android.tools.rendering.RenderLogger
import com.android.tools.rendering.RenderResult
import prevue.application.domain.model.ComposableOrigin
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.Phrase
import prevue.application.domain.model.Verbatim
import prevue.application.domain.model.phrase
import prevue.application.domain.model.FailureKind
import prevue.application.domain.model.RenderOutput
import prevue.application.port.PendingRender
import prevue.application.port.RenderFiles
import prevue.infrastructure.dump.ClasspathSpec

internal data class RenderTiming(
    val taskMs: Long,
    val renderMs: Long,
    val freshLoader: Boolean,
    val phases: MutableMap<String, Long> = mutableMapOf(),
) {
    companion object {
        fun failedBeforeRender(freshLoader: Boolean) = RenderTiming(0, 0, freshLoader)
    }
}

internal enum class TreeOut {
    KEPT, WRITTEN, NONE;

    val written: Boolean get() = this != NONE
}

internal class TreeIn(val read: TreeRead, val out: TreeOut)

internal class RenderOutputs(
    private val monotonic: MonotonicClock,
    private val artifacts: RenderArtifactStore,
    private val chrome: DeviceChromePainter,
    spec: ClasspathSpec? = null,
    private val onBlank: (PreviewSpec, RenderVerdict.Blank, ClassLoader?) -> Unit = { _, _, _ -> },
) {
    private val origins: (Int) -> ComposableOrigin? = spec?.let(::PackageOrigins)?.let { it::of } ?: { null }
    var afterBuild = false
    var lastCompose: List<Map<String, Any?>> = emptyList()
    var lastAdapter: Any? = null
    var lastTree: List<ComposeNode> = emptyList()
        private set
    private var readBroken: String? = null

    fun forgetTree() {
        lastCompose = emptyList()
        lastAdapter = null
        lastTree = emptyList()
    }

    fun drawn(
        p: PreviewSpec, result: RenderResult, logger: RenderLogger, timing: RenderTiming, loader: ClassLoader?, trees: TreeIn,
    ): PendingRender {
        val ph = timing.phases
        var t = monotonic.nowNs()
        val tree = trees.out
        val nodes = treeOf(trees.read, result)
        val compose = if (tree.written) ViewInfoJson.compose(nodes, origins) else emptyList()
        val verdict = RenderVerdict.of(p, result, logger, PreviewProbe(loader), treeEmpty = tree.written && compose.isEmpty(), drewNothing = nodes.isEmpty())
        ph["classifyMs"] = monotonic.elapsedMs(t)
        verdict.blank?.let { onBlank(p, it, loader) }
        if (verdict.failure == null) ViewInfoJson.toolingMismatch(result.rootViews)?.let {
            forgetLiveTree(tree)
            return failed(p, FailureKind.EXCEPTION, phrase("render.toolingMismatch", "surface" to it), timing)
        }
        if (afterBuild && verdict.failure == FailureKind.NOT_FOUND)
            return failed(p, FailureKind.NOT_FOUND, verdict.message ?: Verbatim(""), timing)
        afterBuild = false
        val img = result.renderedImage
        val png = artifacts.imageFile(p.previewId)
        t = monotonic.nowNs()
        val copy = img.copy
        ph["copyMs"] = monotonic.elapsedMs(t)
        t = monotonic.nowNs()
        DeviceChromePainter.layoutOf(p)?.let { layout -> copy?.let { chrome.paint(it, layout, clearCorners = true) } }
        ph["chromeMs"] = monotonic.elapsedMs(t)
        val status = result.renderResult?.status?.toString() ?: "null"
        t = monotonic.nowNs()
        val treeJson = mapOf(
            "fqn" to p.fqn, "previewId" to p.previewId, "params" to p.params, "file" to p.file?.location,
            "image" to png.absolutePath, "imageSize" to listOf(img.width, img.height),
            "renderResult" to status, "failure" to verdict.failure?.name, "message" to verdict.message?.text, "warnings" to verdict.warnings,
            "timings" to mapOf("taskMs" to timing.taskMs, "renderMs" to timing.renderMs, "freshLoader" to timing.freshLoader),
            "layoutlibViewInfo" to if (tree.written) result.rootViews.map { ViewInfoJson.layoutlib(it) } else emptyList(),
            "composeViewInfo" to if (tree.written) keptForLive(tree, compose, nodes, result) else emptyList(),
        )
        ph["treeMs"] = monotonic.elapsedMs(t)
        val ok = verdict.failure == null
        val writing = artifacts.write(p.previewId, copy, treeJson, !ok)
        val pixels = copy?.takeIf { ok }?.let { pixelHash(it.toBitmap().pixels) }
        val width = img.width
        val out = RenderOutput(
            ok, p, null, null, width, img.height, timing.taskMs, timing.renderMs,
            status, verdict.failure, verdict.message, timing.freshLoader, verdict.warnings, ph.toMap(), pixels,
            reopensToResize = StickyScaffolds.among(nodes),
        )
        return PendingRender(out) {
            RenderFiles(png.takeIf { ok }?.artifact(), artifacts.treeFile(p.previewId).artifact(), artifacts.thumbnail(p.previewId, width, ok), writing.await())
        }
    }

    private fun forgetLiveTree(tree: TreeOut) {
        if (tree == TreeOut.KEPT) forgetTree()
    }

    private fun keptForLive(
        tree: TreeOut, compose: List<Map<String, Any?>>, nodes: List<ComposeNode>, result: RenderResult,
    ): List<Map<String, Any?>> {
        if (tree == TreeOut.KEPT) keepTree(compose, nodes, result)
        return compose
    }

    private fun keepTree(compose: List<Map<String, Any?>>, nodes: List<ComposeNode>, result: RenderResult) {
        lastCompose = compose
        lastTree = nodes
        lastAdapter = ViewInfoJson.adapter(result.rootViews)
    }

    private fun treeOf(read: TreeRead, result: RenderResult): List<ComposeNode> = when (read) {
        is TreeRead.Built -> read.tree
        TreeRead.NotCompose -> emptyList()
        TreeRead.Kept -> keptTreeOf(result)
        is TreeRead.Failed -> {
            warnReadOnce(read.why)
            keptTreeOf(result)
        }
    }

    private fun keptTreeOf(result: RenderResult): List<ComposeNode> =
        lastTree.takeIf { lastAdapter != null && ViewInfoJson.adapter(result.rootViews) === lastAdapter }.orEmpty()

    private fun warnReadOnce(why: String) {
        if (readBroken != null) return
        readBroken = why
        System.err.println("[prevue] 트리를 지금 화면으로 짓지 못했다 — 이 어댑터의 직전 트리를 쥐고 있으면 그 트리가, 아니면 빈 트리가 나간다: $why")
    }

    fun isNewAdapter(result: RenderResult): Boolean = ViewInfoJson.adapter(result.rootViews) !== lastAdapter

    fun failed(p: PreviewSpec, kind: FailureKind, message: Phrase, timing: RenderTiming): PendingRender {
        afterBuild = afterBuild && kind == FailureKind.NOT_FOUND
        val treeJson = mapOf(
            "fqn" to p.fqn, "previewId" to p.previewId, "failure" to kind.name, "message" to message.text,
            "composeViewInfo" to emptyList<Any>(), "layoutlibViewInfo" to emptyList<Any>(),
        )
        val writing = if (afterBuild) null else artifacts.write(p.previewId, null, treeJson, failed = true)
        val out = RenderOutput(
            false, p, null, null, 0, 0, timing.taskMs, timing.renderMs,
            "FAILED", kind, message, timing.freshLoader,
        )
        return PendingRender(out) {
            RenderFiles(image = null, tree = writing?.let { artifacts.treeFile(p.previewId).artifact() }, phases = writing?.await().orEmpty())
        }
    }

    companion object {
        fun discard(out: RenderOutput) {
            val png = out.image?.let { File(it.absolutePath) }
            listOfNotNull(png, png?.thumbnailFile(), out.tree?.let { File(it.absolutePath) }).forEach { it.delete() }
        }

        fun lost(out: RenderOutput): Boolean = out.image?.let { File(it.absolutePath).isFile } == false

        fun pixelHash(pixels: IntArray): Long {
            var h = FNV_OFFSET
            for (v in pixels) h = (h xor v.toLong()) * FNV_PRIME
            return h
        }

        private const val FNV_OFFSET = 1469598103934665603L
        private const val FNV_PRIME = 1099511628211L
    }
}
