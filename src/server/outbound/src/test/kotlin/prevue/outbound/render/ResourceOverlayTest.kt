package prevue.outbound.render

import com.android.ide.common.resources.ResourceItem
import com.android.ide.common.resources.configuration.FolderConfiguration
import java.lang.reflect.Proxy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ResourceOverlayTest {
    private fun cfg(q: String) = FolderConfiguration.getConfigForQualifierString(q)!!
    private fun item(q: String): ResourceItem {
        val c = cfg(q)
        return Proxy.newProxyInstance(javaClass.classLoader, arrayOf(ResourceItem::class.java)) { _, m, _ ->
            if (m.name == "getConfiguration") c else null
        } as ResourceItem
    }

    @Test fun `일부 값이 보여도 XML이 끝나기 전에는 적용하지 않는다`() {
        val value = """<resources><string name="title">Warm tea"""
        assertFalse(ResourceOverlay.completeXml(value))
        assertFalse(ResourceOverlay.completeXml("$value</string>"))
        assertTrue(ResourceOverlay.completeXml("$value</string></resources>"))
        assertFalse(ResourceOverlay.completeXml("<!DOCTYPE resources><resources/>"))
    }

    @Test fun `같은 한정자가 먼저다`() {
        assertEquals(1, ResourceOverlay.slotOf(listOf(item(""), item("night"), item("night-v8")), cfg("night")))
        assertEquals(0, ResourceOverlay.slotOf(listOf(item(""), item("v21")), cfg("")))
    }

    @Test fun `판 한정자만 다르면 같은 자리다`() {
        assertEquals(1, ResourceOverlay.slotOf(listOf(item(""), item("night-v8")), cfg("night")))
        assertEquals(1, ResourceOverlay.slotOf(listOf(item(""), item("ldrtl-v17")), cfg("ldrtl")))
    }

    @Test fun `판만 다른 것이 여럿이거나 다른 한정자면 가르지 않는다`() {
        assertEquals(-1, ResourceOverlay.slotOf(listOf(item("v21"), item("v23")), cfg("")))
        assertEquals(-1, ResourceOverlay.slotOf(listOf(item("land")), cfg("night")))
    }
}
