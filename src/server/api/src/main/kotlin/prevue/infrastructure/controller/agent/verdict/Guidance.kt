package prevue.infrastructure.controller.agent.verdict

import prevue.domain.model.BlockedRequest
import prevue.domain.model.Blocker
import prevue.domain.model.Tab
import prevue.domain.model.Vacancy
import prevue.domain.model.VacantTab

internal fun refused(cause: Throwable): Reply? {
    val guidance = when (cause) {
        is BlockedRequest -> cause.blocker.guidance()
        is VacantTab -> cause.tab.guidance()
        else -> return null
    }
    return Reply(400, mapOf("ok" to false, "error" to guidance))
}

private fun Blocker.guidance(): String = when (this) {
    Blocker.NothingShown -> "No preview is open — call show with a file path first"
    Blocker.NoBoard -> "No board is open — call show with a file path first"
    Blocker.NotInteractive -> "Only an interactive card changes its size or system UI — call focus with index and on=true first"
    Blocker.NothingToWait -> "There is no file to wait for — call show with a file path first"
    Blocker.WatchOff -> "File watching is off, so saves aren't picked up — call reload to redraw"
    is Blocker.OutsideWatch ->
        "This server doesn't watch ${files.joinToString()} — it is outside the modules this server renders. " +
            "Call show with the file's absolute path to find or start the server for its app"
}

private fun Tab.guidance(): String =
    if (vacant == Vacancy.DELETED) "${file.name} was deleted — call show with another file"
    else "${file.name} has no @Preview function (only top-level functions are found) — write one, then call show with the file"
