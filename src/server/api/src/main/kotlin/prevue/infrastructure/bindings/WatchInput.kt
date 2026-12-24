package prevue.infrastructure.bindings

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharedFlow

public interface WatchInput {
    public val logs: SharedFlow<String>
    public fun start(scope: CoroutineScope)
}
