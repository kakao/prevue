package prevue.infrastructure.render

import java.io.File
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import prevue.infrastructure.bindings.PortBindings
import prevue.server.fake.dispatchersOn

class BootingEngineTest {
    @Test fun `부팅을 기다리지 않고 출력 경로와 초기값을 읽는다`(@TempDir out: File) = runTest {
        val engine = BootingEngine(this, out, dispatchersOn(StandardTestDispatcher(testScheduler))) { error("부팅 중단") }
        val meter = PortBindings.rendererMeter(engine)
        assertSame(PortBindings.renderer(engine), meter)
        assertEquals(out.absolutePath, meter.outputLocation)
        assertEquals(0L, meter.bootstrapMs)
        assertEquals(0, meter.loaderGen)
        assertEquals(0, meter.tasksOnLoader)
        assertEquals(0L, meter.outBytes)
        assertEquals(0L, meter.outMaxBytes)
        assertNull(meter.touchModeError)
    }
}
