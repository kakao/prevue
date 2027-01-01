package prevue.application.port

import prevue.domain.model.WatchStats

fun interface WatchMeter {
    fun stats(): WatchStats?
}
