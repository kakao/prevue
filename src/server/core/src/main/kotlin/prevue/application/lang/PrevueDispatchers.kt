package prevue.application.lang

import kotlinx.coroutines.CoroutineDispatcher

class PrevueDispatchers(val io: CoroutineDispatcher, val default: CoroutineDispatcher)
