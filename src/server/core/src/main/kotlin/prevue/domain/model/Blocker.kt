package prevue.domain.model

sealed interface Blocker {
    data object NothingShown : Blocker
    data object NoBoard : Blocker
    data object NotInteractive : Blocker
    data object NothingToWait : Blocker
    data object WatchOff : Blocker
    data class OutsideWatch(val files: List<String>) : Blocker
}

class BlockedRequest(val blocker: Blocker) : IllegalArgumentException(blocker.toString())

fun <T : Any> T?.orBlocked(blocker: Blocker): T = this ?: throw BlockedRequest(blocker)

fun requireUnblocked(open: Boolean, blocker: () -> Blocker) {
    if (!open) throw BlockedRequest(blocker())
}
