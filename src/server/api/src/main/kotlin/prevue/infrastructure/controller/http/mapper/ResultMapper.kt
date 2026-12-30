package prevue.infrastructure.controller.http.mapper

import prevue.domain.model.Coverer
import prevue.domain.model.FailureKind
import prevue.domain.model.CloseResult
import prevue.domain.model.FocusResult
import prevue.domain.model.TabView
import prevue.domain.model.ReloadResult
import prevue.domain.model.SaveTiming
import prevue.domain.model.Settled
import prevue.domain.model.Shot
import prevue.domain.model.ShowResult
import prevue.domain.model.Aim
import prevue.domain.model.Miss
import prevue.domain.model.Numbered
import prevue.domain.model.Container
import prevue.domain.model.ScrollResult
import prevue.domain.model.SeenItem
import prevue.domain.model.GoneItem
import prevue.domain.model.Progress
import prevue.domain.model.Semantics
import prevue.domain.model.TouchResult
import prevue.domain.model.TypeResult
import prevue.infrastructure.controller.http.artifactUrl

internal fun Shot.toJson(): Map<String, Any?> = out.toJson() + mapOf(
    "compile" to compile?.toJson(), "totalMs" to totalMs, "by" to by,
    "imageUrl" to artifactUrl(out.image, artifactRevision), "treeUrl" to artifactUrl(out.tree, artifactRevision),
)

internal fun SaveTiming.toJson(): Map<String, Any?> = mapOf("detectMs" to detectMs, "waitMs" to waitMs)

internal fun ShowResult.toJson(): Map<String, Any?> = shot.toJson() +
    present("atMs" to atMs, "frames" to frames, "settled" to settled) +
    (timing?.toJson() ?: emptyMap()) +
    present(
        "saveToScreenMs" to saveToScreenMs, "tab" to tab?.name?.lowercase(), "closedTab" to closedTab,
        "coldMs" to coldMs, "lines" to lines,
    ) +
    mapOf("stale" to stale.staleJson())

private fun present(vararg pairs: Pair<String, Any?>): Map<String, Any?> = pairs.filter { it.second != null }.toMap()

internal fun Settled.toJson(): Map<String, Any?> = shot.out.toJson() + mapOf(
    "totalMs" to shot.totalMs, "by" to shot.by, "stale" to stale.staleJson(),
    "imageUrl" to artifactUrl(shot.out.image, shot.artifactRevision), "treeUrl" to artifactUrl(shot.out.tree, shot.artifactRevision), "frames" to frameStats,
)

internal fun ReloadResult.CompileFailed.toJson(): Map<String, Any?> = mapOf(
    "ok" to false, "failure" to FailureKind.COMPILE.name, "message" to (compile.hint?.let { "${it.text}\n" } ?: "") + compile.messages,
    "stale" to stale.staleJson(),
    "compile" to compile.toJson(), "totalMs" to totalMs, "by" to by, "preview" to preview.toJson(),
) + (timing?.toJson() ?: emptyMap()) +
    (lines?.let { mapOf("lines" to it) } ?: emptyMap())

internal fun ReloadResult.toJson(): Map<String, Any?> = when (this) {
    is ReloadResult.Rendered -> result.toJson()
    is ReloadResult.CompileFailed -> toJson()
    ReloadResult.NothingShown -> mapOf("ok" to false, "error" to "보여 주는 프리뷰가 없다 — 먼저 show")
    is ReloadResult.Unchanged -> mapOf("ok" to true, "unchanged" to true, "files" to files)
    is ReloadResult.ResourcesStale -> mapOf("ok" to false, "files" to files, "message" to why.text, "stale" to stale.staleJson())
    is ReloadResult.NeedsGradleBuild -> mapOf("ok" to false, "files" to files, "message" to why.text, "stale" to stale.staleJson())
}

internal fun FocusResult.toJson(): Map<String, Any?> = when (this) {
    is FocusResult.On -> result.toJson() + mapOf("focus" to index, "interactive" to true) + (size?.toJson()?.let { mapOf("size" to it) } ?: emptyMap())
    is FocusResult.Off -> mapOf("ok" to true, "focus" to index, "interactive" to false)
}

internal fun ScrollResult.toJson(): Map<String, Any?> = when (this) {
    is ScrollResult.Settled -> result.toJson() + mapOf(
        "moved" to moved, "container" to container?.toJson(),
        "appeared" to appeared.map { it.toJson() }, "disappeared" to disappeared.map { it.toJson() },
        "passed" to passed.map { it.toJson() },
    ) + (if (sought) mapOf("found" to found?.toJson()) else emptyMap())
    is ScrollResult.Missed -> miss.toJson()
}

internal fun Container.toJson(): Map<String, Any?> = mapOf("at" to at, "box" to box, "axis" to axis) + (list?.let {
    mapOf(
        "total" to it.total, "first" to it.first, "last" to it.last,
        "canScrollForward" to it.canScrollForward, "canScrollBackward" to it.canScrollBackward,
    ).filterValues { value -> value != null }
} ?: emptyMap())

internal fun SeenItem.toJson(): Map<String, Any?> = mapOf(
    "index" to index, "key" to key, "box" to box, "visible" to visible, "at" to at, "semantics" to semantics?.toJson(),
).filterValues { it != null }

internal fun GoneItem.toJson(): Map<String, Any?> = mapOf("index" to index, "key" to key, "semantics" to semantics?.toJson()).filterValues { it != null }

internal fun Semantics.toJson(): Map<String, Any?> = mapOf(
    "text" to text, "contentDescription" to contentDescription, "stateDescription" to stateDescription, "editableText" to editableText,
    "heading" to heading.takeIf { it }, "role" to role, "testTag" to testTag,
    "selected" to selected, "toggleableState" to toggleableState, "disabled" to disabled.takeIf { it }, "focused" to focused.takeIf { it },
    "progress" to progress?.toJson(),
    "actions" to actions.takeIf { it.isNotEmpty() }?.let { actions -> ACTIONS.filter { it in actions } },
).filterValues { it != null }

private val ACTIONS = listOf("click", "longClick", "scrollBy", "setText")

private fun Progress.toJson(): Map<String, Any> =
    mapOf("current" to current, "min" to min, "max" to max) + (if (steps > 0) mapOf("steps" to steps) else emptyMap())

internal fun Aim.toJson(): Map<String, Any?> =
    mapOf("at" to at, "index" to index, "of" to of, "name" to node.name, "bounds" to node.sameBox, "point" to listOf(x, y))

internal fun Miss.toJson(): Map<String, Any?> {
    val bare = at.substringBefore('#')
    fun list(ns: List<Numbered>, numbered: Boolean = true) = ns.map { (node, k) ->
        val name = bare + if (numbered) "#$k" else ""
        mapOf("at" to name, "item" to k.takeUnless { numbered }, "name" to node.name, "bounds" to node.sameBox).filterValues { it != null }
    }
    fun fail(error: String, vararg more: Pair<String, Any?>) = mapOf("ok" to false, "error" to error) + more
    return when (this) {
        is Miss.BadAt -> fail("겨냥은 <파일>:<라인>[#N] 이다 — '$at'")
        is Miss.Choose -> if (mixedLists) fail(MIXED_LISTS.format(at), "need" to "choose", "matches" to list(candidates, numbered = false))
            else fail("$at 에 노드가 ${candidates.size}개다 — $NTH", "need" to "choose", "matches" to list(candidates), *total(total))
        is Miss.NoSuch -> fail(noSuch(), "matches" to list(candidates), *total(total))
        is Miss.OffScreen -> fail("$at 은 지금 화면에 없다", "matches" to list(candidates))
        is Miss.Covered -> fail(covered(), *coveredBy(by))
        is Miss.Behind -> fail("$at $BEHIND", *coveredBy(by))
        is Miss.Missing -> fail("$at $NOT_IN_TREE")
        is Miss.Broken -> fail("휠을 넣지 못했다 — 렌더러의 모양이 다르다(서버 로그)")
    }
}

private const val NTH = "#N 으로 고른다(목록 아이템은 목록 전체에서 N번째, 아니면 읽는 순서)"
private const val MIXED_LISTS = "%s 이 목록 여러 개에 있다 — 어느 목록의 #N 인지 가릴 수 없다. matches의 bounds에서 좌표를 골라 touch의 x와 y로 전달한다"

private fun Miss.NoSuch.noSuch() = if (total != null) "$at — 목록은 ${total}개다" else {
    val last = at.substringBefore('#') + "#${candidates.size}"
    "$at — 그 줄의 후보는 ${candidates.size}개다(읽는 순서, 마지막 $last). 게으른 목록의 아이템이면 목록 순번을 못 읽은 것이다 — matches 에서 다시 고른다"
}

private fun total(count: Int?): Array<Pair<String, Any?>> = if (count != null) arrayOf("total" to count) else emptyArray()
private fun coveredBy(by: Coverer?): Array<Pair<String, Any?>> = if (by != null) arrayOf("coveredBy" to by.toJson()) else emptyArray()
private fun Coverer.toJson(): Map<String, Any> = listOfNotNull(at?.let { "at" to it }, "name" to name, "bounds" to bounds).toMap()

private fun Miss.Covered.covered() = "$at 가운데의 터치를 다른 요소가 받아 누르지 않았다 — 가려졌으면 scroll로 드러내거나 덮은 팝업을 닫은 뒤 다시 누른다" +
    if (by?.at != null) ". 그 요소를 누르려면 coveredBy의 at으로 겨냥한다" else ""

private const val BEHIND = "위에 다른 창(팝업 · 다이얼로그)이 떠 있어 굴리지 않았다 — 그 창을 닫거나, at 없이 불러 그 창을 굴린다"

private const val NOT_IN_TREE = "의 노드가 지금 화면의 트리에 없다"

internal fun Miss.status() = if (this is Miss.Choose) 409 else 422

internal fun TypeResult.toJson(): Map<String, Any?> = when (this) {
    is TypeResult.Settled -> result.toJson()
    is TypeResult.Rejected -> mapOf(
        "ok" to false, "error" to "포커스된 텍스트 필드가 없다 — touch의 at 인자에 파일:라인을 지정해 필드를 먼저 누른다", "why" to why,
    )
}

internal fun TouchResult.toJson(): Map<String, Any?> = when (this) {
    is TouchResult.Settled -> result.toJson() + (aim?.let { mapOf("at" to it.toJson()) } ?: emptyMap()) +
        (point?.let { mapOf("point" to it) } ?: emptyMap())
    is TouchResult.Missed -> miss.toJson()
    is TouchResult.Sent -> mapOf("ok" to true, "type" to type, "x" to x, "y" to y, "by" to by, "settled" to false)
}

internal fun TabView.toJson(): Map<String, Any?> = mapOf("file" to file.id.location, "module" to module, "active" to active, "stale" to stale,
    "vacant" to vacant?.name?.lowercase()) + (sourceSet?.let { mapOf("sourceSet" to it) } ?: emptyMap())

internal fun CloseResult.toJson(): Map<String, Any?> = mapOf("ok" to true, "closed" to closed, "active" to active, "tabs" to tabs.map { it.toJson() })
