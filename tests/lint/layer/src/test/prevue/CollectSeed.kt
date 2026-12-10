package prevue

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach

suspend fun collectSeed(flow: Flow<Int>, scope: CoroutineScope) {
    flow.collect {} // 잡는다 ForbiddenMethodCall/test-collect
    flow.collectLatest {} // 잡는다 ForbiddenMethodCall/test-collect
    flow.onEach {}.launchIn(scope) // 잡는다 ForbiddenMethodCall/test-collect
}
