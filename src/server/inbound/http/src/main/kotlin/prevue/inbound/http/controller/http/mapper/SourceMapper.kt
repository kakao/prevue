package prevue.inbound.http.controller.http.mapper

import java.nio.file.Path
import kotlin.io.path.invariantSeparatorsPathString
import prevue.domain.model.CompileResult
import prevue.domain.model.ComposableDefinition
import prevue.domain.model.ComposableOrigin
import prevue.domain.model.ComposablePreviews
import prevue.domain.model.PreviewSpec
import prevue.domain.model.RenderOutput
import prevue.domain.model.Selection
import prevue.domain.model.SelectionOrigin
import prevue.domain.model.SourceIndex
import prevue.domain.model.SourceFile
import prevue.json.string
import prevue.json.strings
import prevue.domain.model.Pointed

internal fun PreviewSpec.toJson(): Map<String, Any?> = mapOf(
    "fqn" to fqn, "previewId" to previewId, "params" to params, "file" to file?.location, "index" to index,
    "methodParams" to methodParams,
)

internal fun SourceFile.relTo(repoRoot: Path): String {
    val path = Path.of(id.location).normalize()
    val display = if (path.startsWith(repoRoot)) repoRoot.relativize(path) else path
    return display.invariantSeparatorsPathString
}

internal fun ComposableDefinition.toJson(repoRoot: Path): Map<String, Any?> =
    mapOf("path" to file.id.location, "rel" to file.relTo(repoRoot), "module" to file.module)

internal fun composablePreviewsJson(found: ComposablePreviews, repoRoot: String): Map<String, Any?> {
    val root = Path.of(repoRoot).toAbsolutePath().normalize()
    return mapOf(
        "of" to found.name,
        "definitions" to found.definitions.map { it.toJson(root) },
        "previews" to found.previews.map {
            mapOf("fqn" to it.fqn, "fn" to it.function, "file" to it.file.id.location, "rel" to it.file.relTo(root), "module" to it.file.module)
        },
    )
}

internal fun RenderOutput.toJson(): Map<String, Any?> = mapOf(
    "ok" to ok, "warnings" to warnings, "preview" to preview.toJson(), "image" to image?.absolutePath, "thumb" to thumbnail?.absolutePath,
    "tree" to tree?.absolutePath, "width" to width, "height" to height, "taskMs" to taskMs, "renderMs" to renderMs, "status" to status,
    "failure" to failure?.name, "message" to message?.text, "freshLoader" to freshLoader, "phases" to phases.toSortedMap(),
)

internal fun CompileResult.toJson(): Map<String, Any?> = mapOf("ok" to ok, "exitCode" to exitCode, "messages" to messages, "ms" to ms, "files" to files)

internal fun SourceIndex.toJson(): Map<String, Any?> = mapOf("root" to root, "roots" to roots, "files" to files)

internal fun Selection.toJson(): Map<String, Any?> = mapOf(
    "ok" to true, "ref" to ref, "file" to file, "line" to line,
    "node" to node, "chain" to chain, "userChain" to userChain, "bounds" to bounds,
    "preview" to preview?.toJson(), "image" to image, "tree" to tree,
    "interactive" to interactive, "by" to by, "at" to at,
) + origin?.let { mapOf("origin" to it.toJson()) }.orEmpty()

private fun SelectionOrigin.toJson(): Map<String, Any?> = mapOf("kind" to kind.key) + module?.let { mapOf("module" to it) }.orEmpty()

internal fun Map<String, Any?>.toPointed(): Pointed =
    Pointed(
        string("node"), strings("chain"), this["bounds"], string("previewId"), this["userChain"]?.let { strings("userChain") },
        ComposableOrigin.of(string("origin")),
    )
