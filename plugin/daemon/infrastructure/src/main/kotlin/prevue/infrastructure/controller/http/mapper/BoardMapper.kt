// 보드와 카드 → JSON. `/board` · `prevue wait` · status 가 같은 모양을 싣는다.
package prevue.infrastructure.controller.http.mapper
import prevue.application.domain.rule.Thumbnails
import prevue.infrastructure.controller.http.artifactUrl

import prevue.application.domain.model.BoardView
import prevue.application.domain.model.CardResult
import prevue.application.domain.model.CardView
import prevue.application.port.FailureKind

internal fun BoardView.toJson(): Map<String, Any?> = mapOf(
    "file" to file.absolutePath, "focus" to focus, "gen" to gen, "cards" to cards.map { it.toJson() },
)

internal fun CardView.toJson(): Map<String, Any?> = mapOf(
    "index" to index, "previewId" to previewId, "fqn" to fqn, "name" to name,
    "params" to params, "gen" to gen, "stale" to stale, "rendered" to rendered,
    "paramIndex" to paramIndex, "paramCount" to paramCount, "paramLabel" to paramLabel,
    "ok" to ok, "failure" to failure?.name, "message" to message?.text,
    "width" to width, "height" to height, "imageUrl" to artifactUrl(image, artifactRevision), "treeUrl" to artifactUrl(tree, artifactRevision),
    "image" to image?.absolutePath, "thumb" to Thumbnails.of(image, width ?: 0)?.absolutePath, "tree" to tree?.absolutePath,
    "taskMs" to taskMs, "renderMs" to renderMs, "phases" to phases?.toSortedMap(), "changed" to changed,
)

internal fun CardResult.toJson(): Map<String, Any?> = when (this) {
    is CardResult.Drawn -> shot.toJson() + mapOf("index" to index) + (if (cached) mapOf("cached" to true) else emptyMap())
    is CardResult.WriteFailed -> mapOf("ok" to false, "index" to index, "failure" to FailureKind.EXCEPTION.name, "message" to message.text) +
        (if (cached) mapOf("cached" to true) else emptyMap())
    is CardResult.Skipped -> mapOf("ok" to false, "index" to index, "skipped" to reason.name.lowercase())
    is CardResult.Pending -> mapOf("ok" to true, "index" to index, "pending" to true)
}
