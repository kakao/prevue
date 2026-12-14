package prevue.application.lang

import java.util.concurrent.CompletableFuture
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.yield
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class RunCatchingCancellableTest {
    @Test fun `값과 실패는 Result 로 받는다`() {
        assertEquals(Result.success(1), runCatchingCancellable { 1 })
        val failed = runCatchingCancellable { error("boom") }
        assertTrue(failed.exceptionOrNull() is IllegalStateException)
    }

    @Test fun `코루틴 취소는 다시 던진다`() = runTest {
        var swallowed = false
        val job = async(start = CoroutineStart.UNDISPATCHED) {
            runCatchingCancellable { awaitCancellation() }.onFailure { swallowed = true }
            yield()
        }
        job.cancel()
        assertThrows<CancellationException> { job.await() }
        assertFalse(swallowed)
    }

    @Test fun `취소된 Future 의 취소도 다시 던진다`() {
        val future = CompletableFuture<Int>().apply { cancel(false) }
        assertThrows<java.util.concurrent.CancellationException> { runCatchingCancellable { future.get() } }
    }
}
