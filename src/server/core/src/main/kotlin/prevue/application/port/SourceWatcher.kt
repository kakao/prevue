package prevue.application.port

import prevue.application.domain.model.SourceChange
import dev.zacsweers.metro.Qualifier
import java.io.File
import kotlinx.coroutines.flow.Flow

interface SourceWatcher {
    fun changes(hot: () -> List<File>, alreadyShown: (File, Long) -> Boolean = { _, _ -> false }): Flow<SourceChange>

    val stats: Map<String, Any?>
}

@Qualifier
annotation class ValueFiles
