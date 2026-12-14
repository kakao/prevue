package prevue.infrastructure.bindings

import java.io.File
import java.nio.file.Files
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class PrevueCheckoutTest {
    @Test fun `판은 데몬이 뜰 때의 VERSION 이다 — 설치 폴더가 제자리에서 갈려도 그대로다`() {
        val root = Files.createTempDirectory("checkout").toFile()
        try {
            val versionFile = File(root, "VERSION").apply { writeText("0.24.1\n") }
            val checkout = PrevueCheckout(File(root, "viewer"), root = root.path)
            versionFile.writeText("0.25.0\n")
            assertEquals("0.24.1", checkout.version)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test fun `VERSION 이 없으면 판도 없다`() {
        val root = Files.createTempDirectory("checkout").toFile()
        try {
            assertNull(PrevueCheckout(File(root, "viewer")).version)
        } finally {
            root.deleteRecursively()
        }
    }
}
