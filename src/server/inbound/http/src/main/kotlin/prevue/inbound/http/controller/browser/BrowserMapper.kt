package prevue.inbound.http.controller.browser

import java.nio.file.Path
import prevue.domain.model.SourceId
import prevue.domain.model.Keyed
import prevue.domain.model.Phrase
import prevue.domain.model.Verbatim
import prevue.domain.model.phrase
import prevue.inbound.http.controller.http.mapper.relTo
import prevue.inbound.http.controller.http.mapper.toJson
import prevue.application.service.PreviewCatalog.Listing

internal fun BrowserState.toJson(): Map<String, Any?> = mapOf(
    "version" to version,
    "header" to mapOf("title" to header.title, "tabTitle" to header.tabTitle, "repoPrefix" to header.repoPrefix,
        "repoLeaf" to header.repoLeaf, "module" to header.module, "variant" to header.variant, "repo" to header.repo,
        "branch" to header.branch, "sourceSet" to header.sourceSet),
    "screen" to screen.name.lowercase(),
    "board" to board?.let { b ->
        mapOf("file" to b.file, "gen" to b.gen, "focus" to b.focus, "groups" to b.groups.map { g ->
            mapOf("name" to g.name, "failed" to g.failed, "cards" to g.cards.map { it.toJson() })
        })
    },
    "focus" to focus?.let { f ->
        mapOf("previewId" to f.previewId, "interactive" to f.interactive,
            "imageUrl" to f.imageUrl, "treeUrl" to f.treeUrl, "streamUrl" to f.streamUrl, "pxPerDp" to f.pxPerDp,
            "name" to f.name, "fn" to f.fn, "size" to f.size?.toJson(), "systemUi" to f.systemUi?.toJson(), "deviceInsets" to f.deviceInsets?.toJson(),
            "postures" to f.postures.map { mapOf("size" to it.sizeJson(), "imageUrl" to it.imageUrl) }, "inPlace" to f.inPlace,
            "liveWidth" to f.liveWidth, "liveHeight" to f.liveHeight)
    },
    "stale" to stale.map { mapOf("head" to it.head.toJson(), "why" to it.why.map { w -> w.toJson() }) },
    "busy" to busy,
    "buildPending" to buildPending,
    "boardNote" to boardNote?.toJson(),
    "who" to who?.toJson(),
    "timing" to timing.map { mapOf("label" to it.label.toJson(), "ms" to it.ms, "over" to it.over, "text" to it.text, "head" to it.head) },
    "error" to error?.toJson(),
    "selection" to selection?.toJson(),
    "choice" to choice?.let { mapOf("fileName" to it.fileName, "line" to it.line, "candidates" to it.candidates, "repoRoot" to it.repoRoot) },
    "tabs" to tabs.map {
        mapOf("key" to it.key, "name" to it.name, "dim" to it.dim, "module" to it.module, "title" to it.title, "active" to it.active, "stale" to it.stale,
            "sourceSet" to it.sourceSet)
    },
    "settle" to settle?.toJson(),
    "vacant" to vacant?.toJson(),
)

private fun PostureImage.sizeJson(): Map<String, Any?> =
    size.toJson() ?: mapOf("kind" to "original", "key" to size.key, "widthDp" to dp.width, "heightDp" to dp.height)

internal fun CardState.toJson(): Map<String, Any?> = mapOf(
    "index" to index, "previewId" to previewId, "label" to label, "title" to title, "args" to args,
    "specs" to specs.map { mapOf("kind" to it.kind, "text" to it.text.toJson()) },
    "ok" to renderSucceeded, "rendered" to hasResult, "stale" to stale, "isFocus" to isFocus,
    "imageUrl" to imageUrl, "treeUrl" to treeUrl, "failure" to failure?.toJson(),
    "widthDp" to widthDp, "heightDp" to heightDp, "dpGuess" to dpGuess,
)

internal fun UiEvent.toJson(): Map<String, Any?> = when (this) {
    is UiEvent.Flash -> mapOf("kind" to "flash", "text" to text.toJson())
    UiEvent.PreviewFiles -> mapOf("kind" to "previewFiles")
    UiEvent.GalleryShots -> mapOf("kind" to "galleryShots")
    UiEvent.ProjectFiles -> mapOf("kind" to "projectFiles")
}

internal fun previewFilesJson(listing: Listing, repoRoot: String, kept: (SourceId) -> Map<String, Any?>? = { null }): Map<String, Any?> {
    val root = Path.of(repoRoot).toAbsolutePath().normalize()
    val index = (listing as? Listing.Ready)?.index
    return buildMap {
        if (listing == Listing.Failed) put("failure", "index")
        put("ready", index != null)
        put("files", index?.files.orEmpty().map { f ->
            mapOf("path" to f.file.id.location, "rel" to f.file.relTo(root), "module" to f.file.module, "mtime" to f.mtimeMs, "functions" to f.functions,
                "previews" to f.functions.map { fn -> mapOf("fn" to fn, "calls" to f.calls[fn].orEmpty()) }, "shots" to kept(f.file.id))
        })
        put("composables", index?.let { it.composables + it.innerComposables }.orEmpty()
            .flatMap { (name, defs) -> defs.map { mapOf("name" to name) + it.toJson(root) } })
    }
}

internal fun BrowserPresenter.OpenResult.toJson(): Map<String, Any?> = when (this) {
    BrowserPresenter.OpenResult.Opened -> mapOf("ok" to true)
    is BrowserPresenter.OpenResult.NoPreview -> mapOf("ok" to false, "kind" to "none", "message" to message.toJson())
    is BrowserPresenter.OpenResult.OtherApp -> mapOf("ok" to false, "kind" to "other",
        "message" to phrase("open.otherApp", "file" to file).toJson())
}

internal fun BrowserPresenter.PointResult.toJson(): Map<String, Any?> = when (this) {
    is BrowserPresenter.PointResult.Selected -> selection.toJson()
    BrowserPresenter.PointResult.NeedChoice -> mapOf("ok" to false, "needChoice" to true)
    is BrowserPresenter.PointResult.Unknown -> mapOf("ok" to false, "message" to message.toJson())
}

internal fun Phrase.toJson(): Any = when (this) {
    is Verbatim -> text
    is Keyed -> if (args.isEmpty()) mapOf("t" to key) else mapOf("t" to key, "a" to args.mapValues { (_, v) -> argJson(v) })
}

private fun argJson(v: Any?): Any? = when (v) {
    null, is Number, is Boolean -> v
    is Phrase -> v.toJson()
    else -> v.toString()
}
