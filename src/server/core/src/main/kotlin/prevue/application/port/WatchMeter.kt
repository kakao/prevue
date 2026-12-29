package prevue.application.port

import prevue.application.domain.model.WatchStats

fun interface WatchMeter {
    fun stats(): WatchStats?
}
