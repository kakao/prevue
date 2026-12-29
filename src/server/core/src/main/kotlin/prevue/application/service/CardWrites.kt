package prevue.application.service

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.updateAndGet
import kotlinx.coroutines.launch
import prevue.application.domain.model.Board
import prevue.application.domain.model.CardResult
import prevue.application.domain.model.CardWrite
import prevue.application.domain.model.PreviewSpec

@SingleIn(AppScope::class)
@Inject
class CardWrites(private val ws: Workspace, private val scope: CoroutineScope) {
    private val lastId = MutableStateFlow(0L)
    private val running = MutableStateFlow<Map<CardWrite, Deferred<CardResult>>>(emptyMap())

    fun running(write: CardWrite): Deferred<CardResult>? = running.value[write]

    internal fun start(ed: WorkspaceEditor, board: Board, index: Int, current: PreviewSpec?, work: suspend () -> CardResult): Deferred<CardResult> {
        val write = CardWrite(lastId.updateAndGet { it + 1 }, board.gen)
        val done = CompletableDeferred<CardResult>()
        running.update { it + (write to done) }
        ed.update { state ->
            state.copy(
                current = current ?: state.current,
                board = state.board?.takeIf { it.epoch == board.epoch }?.begin(index, write) ?: state.board,
            )
        }
        var result: CardResult? = null
        scope.launch { result = work() }.invokeOnCompletion { cause ->
            ws.recordCard(board.epoch, index, write, result)
            running.update { it - write }
            result?.let(done::complete) ?: done.completeExceptionally(checkNotNull(cause))
        }
        return done
    }
}
