package prevue.application.port

import prevue.application.domain.model.BuildNotice
import kotlinx.coroutines.flow.Flow

interface BuildWatcher {
    fun changes(): Flow<BuildNotice>
    val stats: Map<String, Any?>
}
