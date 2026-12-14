package prevue.daemon.fake

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import prevue.application.port.MonotonicClock
import prevue.application.port.PrevueDispatchers

val realMonotonic = MonotonicClock(System::nanoTime)
val realDispatchers = PrevueDispatchers(Dispatchers.IO, Dispatchers.Default)

fun dispatchersOn(dispatcher: CoroutineDispatcher, io: CoroutineDispatcher = dispatcher) = PrevueDispatchers(io, dispatcher)
