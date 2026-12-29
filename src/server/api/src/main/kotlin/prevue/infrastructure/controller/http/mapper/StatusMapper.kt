package prevue.infrastructure.controller.http.mapper

import prevue.application.service.WorkspaceStatus.BoardSnapshot
import prevue.application.service.WorkspaceStatus.Companion.lastAnswer
import prevue.domain.model.Keyed
import prevue.domain.model.LastResult
import prevue.domain.model.ReloadResult
import prevue.domain.model.ScreenSize
import prevue.domain.model.Settled
import prevue.domain.model.ShowResult
import prevue.domain.model.StaleReason
import prevue.domain.model.SystemUi
import prevue.domain.model.EdgeToEdge
import prevue.domain.model.BarInsets
import prevue.domain.model.SystemUiState
import prevue.domain.model.Status
import prevue.domain.model.Work
import prevue.infrastructure.json.string

internal fun Status.toJson(): Map<String, Any?> = fields(board?.toJson(), last?.toJson())

internal fun Status.assessedJson(): Map<String, Any?> {
    val cards = board?.let { BoardSnapshot(it, stale).assessedJson() }
    val latest = last?.toJson().orEmpty() + lastAnswer().fields()
    return mapOf("ok" to true) + fields(cards, latest)
}

private fun Status.fields(board: Map<String, Any?>?, last: Map<String, Any?>?): Map<String, Any?> = mapOf(
    "repo" to module.repo, "module" to module.module, "variant" to module.variant, "kotlinModule" to module.kotlinModule,
    "borrowedFrom" to module.borrowedFrom, "borrowedCount" to module.borrowedCount,
    "modules" to module.modules, "renderModules" to renderModules,
    "preview" to preview?.toJson(), "shownBy" to shownBy, "shownAt" to shownAt,
    "board" to board, "interactive" to interactive, "reloadPending" to reloadPending,
    "compilerWarm" to engine.compilerWarm, "bootstrapMs" to engine.bootstrapMs,
    "loaderGen" to engine.loaderGen, "tasksOnLoader" to engine.tasksOnLoader,
    "overlay" to engine.overlay, "out" to engine.out, "outBytes" to engine.outBytes, "outMaxBytes" to engine.outMaxBytes,
    "touchModeError" to engine.touchModeError,
    "selection" to selection?.toJson(), "tabs" to tabs.map { it.toJson() }, "stale" to stale.staleJson(),
    "memory" to mapOf("heapUsedMb" to engine.heapUsedMb, "heapMaxMb" to engine.heapMaxMb, "rssMb" to engine.rssMb),
    "last" to last.orEmpty(),
    "work" to work?.toJson(), "size" to size?.toJson(), "systemUi" to systemUi?.toJson(), "deviceInsets" to deviceInsets?.toJson(), "kmp" to kmp,
) + (module.sourceSet?.let { mapOf("sourceSet" to it) } ?: emptyMap()) +
    (watch?.let { mapOf("watch" to it.source, "staleWatch" to it.build, "valuesWatch" to it.values) } ?: emptyMap())

internal fun ScreenSize.toJson(): Map<String, Any?>? = when (this) {
    ScreenSize.Original -> null
    is ScreenSize.Dp -> mapOf("kind" to "dp", "key" to key, "widthDp" to widthDp, "heightDp" to heightDp)
    is ScreenSize.Device -> mapOf(
        "kind" to "device", "key" to key, "device" to model.id, "name" to model.label, "folded" to folded, "landscape" to landscape,
        "widthDp" to widthDp, "heightDp" to heightDp, "hingeDp" to hingeDp, "dpi" to dpi,
        "orientation" to orientation.key, "widthPx" to widthPx, "heightPx" to heightPx,
        "insetProfile" to insetProfile.toJson(),
    )
}

internal fun SystemUiState.toJson(): Map<String, Any?> = mapOf(
    "choice" to choice.key, "edgeToEdge" to edgeToEdge.key, "annotated" to annotated, "shown" to shown,
    "bars" to bars?.let { b -> mapOf("look" to b.look.key, "insets" to b.insets?.toJson()) },
)

private fun BarInsets.toJson(): Map<String, Any?> =
    mapOf("statusDp" to statusDp, "navDp" to navDp, "source" to source.site, "kind" to source.kind, "sourceUrl" to url)

internal fun Map<String, Any?>.toSystemUi(): SystemUi? = SystemUi.parse(string("systemUi"))

internal fun Map<String, Any?>.toScreenSize(): ScreenSize? =
    ScreenSize.parse(string("size"), string("device"), this["folded"] == true, string("orientation"))

internal fun LastResult.toJson(): Map<String, Any?> = when (this) {
    is ShowResult -> toJson()
    is Settled -> toJson()
    is ReloadResult.CompileFailed -> toJson()
}

internal fun StaleReason.toJson(): Map<String, Any?> =
    mapOf("files" to files, "what" to what.text) + (message?.let { mapOf("message" to it.text) } ?: emptyMap()) +
        mapOf("remedy" to remedy.text, "since" to since) + remedyCall() + if (pending) mapOf("pending" to true) else emptyMap()

private val RECOVERY_TARGETS = mapOf(
    "compile.borrowedArgs" to "target",
    "stale.resources.remedy" to "file",
    "stale.buildFiles.remedy" to "file",
    "stale.rClass.remedy" to "file",
    "stale.classPending.remedy" to "file",
)

private fun StaleReason.remedyCall(): Map<String, Any> {
    val action = remedy as? Keyed ?: return emptyMap()
    val argument = RECOVERY_TARGETS[action.key] ?: return emptyMap()
    val target = action.args[argument] as? String ?: return emptyMap()
    if (!target.startsWith("/")) return emptyMap()
    val call = if (action.key == "stale.classPending.remedy") {
        mapOf("tool" to "reload", "arguments" to mapOf("files" to listOf(target)))
    } else {
        mapOf("tool" to "doctor", "arguments" to mapOf("file" to target))
    }
    return mapOf("remedyCall" to call)
}

internal fun Map<String, StaleReason>.staleJson(): Map<String, Map<String, Any?>> = mapValues { it.value.toJson() }

internal fun Work.toJson(): Map<String, Any?> = when (this) {
    is Work.Compiling -> mapOf("kind" to "compiling", "files" to files.map { it.id.location }, "by" to by)
    is Work.Rendering -> mapOf("kind" to "rendering", "preview" to preview.toJson(), "by" to by)
}

internal fun Map<String, Any?>.toEdgeToEdge(): EdgeToEdge? = EdgeToEdge.parse(string("edgeToEdge"))
