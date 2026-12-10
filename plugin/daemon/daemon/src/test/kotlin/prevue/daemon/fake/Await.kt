package prevue.daemon.fake

import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull

fun <T : Any> awaitValue(what: () -> String, timeoutMs: Long = 5_000, pollMs: Long = 5, read: () -> T?): T = runBlocking {
    withTimeoutOrNull(timeoutMs) {
        var v = read()
        while (v == null) { delay(pollMs); v = read() }
        v
    } ?: error("${what()} — ${timeoutMs}ms 안에 오지 않았다")
}

fun <T : Any> awaitValue(what: String, timeoutMs: Long = 5_000, pollMs: Long = 5, read: () -> T?): T =
    awaitValue({ what }, timeoutMs, pollMs, read)

fun awaitUntil(what: String, timeoutMs: Long = 5_000, pollMs: Long = 5, ok: () -> Boolean) {
    awaitValue(what, timeoutMs, pollMs) { if (ok()) Unit else null }
}

fun eventually(timeoutMs: Long = 5_000, pollMs: Long = 5, ok: () -> Boolean): Boolean = runBlocking {
    withTimeoutOrNull(timeoutMs) {
        while (!ok()) delay(pollMs)
        true
    } ?: false
}

fun <T> StateFlow<T>.awaitState(what: String, timeoutMs: Long = 5_000, ok: (T) -> Boolean): T = runBlocking {
    withTimeoutOrNull(timeoutMs) { first(ok) } ?: error("$what — ${timeoutMs}ms 안에 오지 않았다: $value")
}
