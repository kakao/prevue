package prevue.application.port

import prevue.application.domain.model.SourceChange
import prevue.application.domain.model.SourceId
import dev.zacsweers.metro.Qualifier
import kotlinx.coroutines.flow.Flow

interface SourceWatcher {
    fun changes(hot: () -> List<SourceId>, alreadyShown: (SourceId, Long) -> Boolean = { _, _ -> false }): Flow<SourceChange>

    val stats: Map<String, Any?>
}

@Qualifier
annotation class ValueFiles
