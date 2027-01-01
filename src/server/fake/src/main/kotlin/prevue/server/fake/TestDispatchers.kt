package prevue.server.fake

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import prevue.common.MonotonicClock
import prevue.common.PrevueDispatchers

val realMonotonic = MonotonicClock(System::nanoTime)
val realDispatchers = PrevueDispatchers(Dispatchers.IO, Dispatchers.Default)

fun dispatchersOn(dispatcher: CoroutineDispatcher, io: CoroutineDispatcher = dispatcher) = PrevueDispatchers(io, dispatcher)
