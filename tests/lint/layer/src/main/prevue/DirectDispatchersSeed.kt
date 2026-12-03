package prevue

import kotlinx.coroutines.Dispatchers.IO // 잡는다 DirectDispatchers
import kotlinx.coroutines.Dispatchers as CoroutineDispatchers // 잡는다 DirectDispatchers
import kotlinx.coroutines.CoroutineDispatcher
import prevue.application.port.PrevueDispatchers

fun dispatchersSeed(injected: PrevueDispatchers): List<CoroutineDispatcher> {
    val defaultDispatcher = CoroutineDispatchers.Default // 잡는다 DirectDispatchers
    val unconfinedDispatcher = kotlinx.coroutines.Dispatchers.Unconfined // 잡는다 DirectDispatchers
    return listOf(IO, defaultDispatcher, unconfinedDispatcher, injected.io)
}
