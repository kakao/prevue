package prevue.application.domain.rule

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.SourceId
import prevue.application.domain.rule.AwaitPolicy.Failure

class AwaitPolicyTest {
    @Test fun `연 뒤로 안 바뀐 파일은 연 그림이고 뒤로 간 mtime은 요청 뒤의 컴파일만 믿는다`() {
        assertTrue(AwaitPolicy.compiled(mtime = 100, compiled = null, openedAtMs = 200, requestedAtMs = 300))
        assertFalse(AwaitPolicy.compiled(mtime = 300, compiled = null, openedAtMs = 200, requestedAtMs = 300))
        assertTrue(AwaitPolicy.compiled(mtime = 40, compiled = 40L to 10L, openedAtMs = 0, requestedAtMs = 500))
        assertFalse(AwaitPolicy.compiled(mtime = 40, compiled = 50L to 10L, openedAtMs = 0, requestedAtMs = 500))
        assertTrue(AwaitPolicy.compiled(mtime = 40, compiled = 60L to 600L, openedAtMs = 0, requestedAtMs = 500))
    }

    @Test fun `실패는 그 컴파일이 읽은 파일이 그대로일 때만 지금의 실패다`() {
        val card = SourceId("/a.kt")
        val theme = SourceId("/b.kt")
        val read = mapOf(card to 100L, theme to 200L)
        assertEquals(Failure.STANDS, AwaitPolicy.failure(read, read::get))
        assertEquals(Failure.SUPERSEDED, AwaitPolicy.failure(read, mapOf(card to 101L, theme to 200L)::get))
        assertEquals(Failure.SUPERSEDED, AwaitPolicy.failure(read, mapOf(card to 40L, theme to 200L)::get))
        assertEquals(Failure.STANDS, AwaitPolicy.failure(read, mapOf(card to 100L)::get))
        assertEquals(Failure.NONE, AwaitPolicy.failure(read) { null })
    }

    @Test fun `그림은 컴파일이 읽은 mtime 이거나 연 뒤로 안 바뀐 파일의 내용이다`() {
        assertTrue(AwaitPolicy.shows(mtime = 100, seen = null, openedAtMs = 200))
        assertFalse(AwaitPolicy.shows(mtime = 300, seen = null, openedAtMs = 200))
        assertTrue(AwaitPolicy.shows(mtime = 300, seen = 300, openedAtMs = 200))
        assertFalse(AwaitPolicy.shows(mtime = 300, seen = 250, openedAtMs = 200))
    }

    @Test fun `보드는 다 새 그림이거나 옆 채우기가 더 그릴 것이 없을 때 답한다`() {
        assertTrue(AwaitPolicy.boardAnswered(allFresh = true, asidesEnded = false))
        assertTrue(AwaitPolicy.boardAnswered(allFresh = false, asidesEnded = true))
        assertFalse(AwaitPolicy.boardAnswered(allFresh = false, asidesEnded = false))
    }
}
