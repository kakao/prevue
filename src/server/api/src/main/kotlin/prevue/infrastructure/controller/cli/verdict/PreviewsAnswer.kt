package prevue.infrastructure.controller.cli.verdict

import prevue.application.domain.model.ComposablePreviews
import prevue.infrastructure.controller.http.mapper.composablePreviewsJson

internal fun composablePreviews(of: String, found: ComposablePreviews?, repoRoot: String): Reply {
    if (found == null) return Reply(
        200,
        mapOf(
            "ok" to false, "ready" to false, "of" to of,
            "error" to "The composable index is still being built — run the same command again in a few seconds",
        ),
        UNAVAILABLE,
    )
    val (code, message) = judged(found)
    val verdict = mapOf("ok" to (code == DONE)) + (message?.let { mapOf("message" to it) } ?: emptyMap())
    return Reply(200, verdict + composablePreviewsJson(found, repoRoot), code)
}

private fun judged(found: ComposablePreviews): Pair<Int, String?> = when {
    found.previews.isNotEmpty() && found.definitions.size > 1 -> DONE to
        "${found.definitions.size} composables are named ${found.name} — the index can't tell which one these previews call. " +
        "Show the person the definition paths and let them choose"
    found.previews.isNotEmpty() -> DONE to null
    found.definitions.isNotEmpty() -> FAILED to
        "No @Preview calls ${found.name} directly (one that calls it through a shared wrapper isn't found) — " +
        "show its definition file, or the file of a screen that calls it"
    else -> FAILED to
        "No @Composable named ${found.name} is defined in this project — it may be a library composable, " +
        "or the name differs (matched exactly, case-sensitive)"
}
