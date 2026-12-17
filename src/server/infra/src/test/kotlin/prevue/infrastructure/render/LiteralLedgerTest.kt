package prevue.infrastructure.render

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class LiteralLedgerTest {
    @Test fun `다시 컴파일한 파일의 패치를 모두 지우고 런타임 교체가 필요한지 알린다`() {
        val ledger = LiteralLedger()
        for (owner in listOf("List", "Detail", "Cart")) ledger.record(owner, mapOf("top" to 40))
        assertTrue(ledger.drop(listOf("List", "Detail")))
        assertNull(ledger.snapshot("List"))
        assertNull(ledger.snapshot("Detail"))
        assertEquals(40, ledger.snapshot("Cart")?.get("top"))
        assertFalse(ledger.drop(listOf("List", "Detail")))
    }
}
