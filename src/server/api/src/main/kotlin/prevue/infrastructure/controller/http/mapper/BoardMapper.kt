package prevue.infrastructure.controller.http.mapper

import prevue.infrastructure.controller.http.artifactUrl

import prevue.application.service.WorkspaceStatus.BoardSnapshot
import prevue.application.service.Boards.CardSnapshot
import prevue.domain.model.BoardView
import prevue.domain.model.CardResult
import prevue.domain.model.CardView
import prevue.domain.model.FailureKind

internal fun BoardView.toJson(): Map<String, Any?> = boardFields() + ("cards" to cards.map { it.toJson() })

private fun BoardView.boardFields() = mapOf("file" to file.id.location, "focus" to focus, "gen" to gen)

internal fun BoardSnapshot.assessedJson(): Map<String, Any?> {
    val rows = board.cards.map { card ->
        card.toJson() + ("ok" to cardOk(card.index)) + assessment.cards.getValue(card.index).imageFields()
    }
    return board.boardFields() + mapOf("ok" to true, "stale" to assessment.stale.staleJson()) + assessment.overall.imageFields() + ("cards" to rows)
}

internal fun CardSnapshot.assessedJson(): Map<String, Any?> =
    result.toJson() + renderAnswer().fields() + (changed?.let { mapOf("changed" to it) } ?: emptyMap())

internal fun CardView.toJson(): Map<String, Any?> = mapOf(
    "index" to index, "previewId" to previewId, "fqn" to fqn, "name" to name,
    "params" to params, "gen" to gen, "stale" to stale, "rendered" to rendered,
    "paramIndex" to paramIndex, "paramCount" to paramCount, "paramLabel" to paramLabel,
    "ok" to ok, "failure" to failure?.name, "message" to message?.text,
    "width" to width, "height" to height, "imageUrl" to artifactUrl(image, artifactRevision), "treeUrl" to artifactUrl(tree, artifactRevision),
    "image" to image?.absolutePath, "thumb" to thumbnail?.absolutePath, "tree" to tree?.absolutePath,
    "taskMs" to taskMs, "renderMs" to renderMs, "phases" to phases?.toSortedMap(), "changed" to changed,
)

internal fun CardResult.toJson(): Map<String, Any?> = when (this) {
    is CardResult.Drawn -> shot.toJson() + mapOf("index" to index) + (if (cached) mapOf("cached" to true) else emptyMap())
    is CardResult.WriteFailed -> mapOf("ok" to false, "index" to index, "failure" to FailureKind.EXCEPTION.name, "message" to message.text) +
        (if (cached) mapOf("cached" to true) else emptyMap())
    is CardResult.Skipped -> mapOf("ok" to false, "index" to index, "skipped" to reason.name.lowercase())
    is CardResult.Pending -> mapOf("ok" to true, "index" to index, "pending" to true)
}
