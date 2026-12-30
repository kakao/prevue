package prevue.infrastructure.controller

import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import prevue.infrastructure.controller.agent.command.COMMANDS
import prevue.infrastructure.controller.agent.command.Runs
import prevue.infrastructure.controller.agent.command.Status

class RoutesTest {
    @Test fun `빠진 명령은 서버를 띄우기 전에 드러난다`() {
        val failure = assertThrows<IllegalStateException> { Routes().build() }
        assertTrue("status" in failure.message.orEmpty())
    }

    @Test fun `빠진 뷰어 경로는 서버를 띄우기 전에 드러난다`() {
        val routes = Routes()
        for (cmd in COMMANDS.filter { it.runs is Runs.Route }) routes.command(cmd) { error("호출하지 않는다") }
        val failure = assertThrows<IllegalStateException> { routes.build() }
        assertTrue("TOUCH" in failure.message.orEmpty())
    }

    @Test fun `같은 명령에 처리 코드를 두 번 연결할 수 없다`() {
        val routes = Routes()
        routes.command(Status) { error("호출하지 않는다") }
        assertThrows<IllegalStateException> { routes.command(Status) { error("호출하지 않는다") } }
    }

    @Test fun `권한이 달라도 같은 요청을 두 곳에서 받을 수 없다`() {
        val routes = Routes()
        routes.command(Status) { error("호출하지 않는다") }
        assertThrows<IllegalStateException> { routes.get("/status") { accepted } }
        assertThrows<IllegalStateException> { routes.post("/status") { accepted } }
    }

    @Test fun `뷰어 의도와 그림 경로도 중복 등록할 수 없다`() {
        val routes = Routes()
        assertThrows<IllegalStateException> { routes.intent(ViewerRoute.TOUCH) { accepted } }
        assertThrows<IllegalStateException> { routes.enqueue(ViewerRoute.OPEN) {} }
        routes.enqueue(ViewerRoute.TOUCH) {}
        assertThrows<IllegalStateException> { routes.enqueue(ViewerRoute.TOUCH) {} }
        routes.getFiles("/gallery/shot/", ".png") { accepted }
        assertThrows<IllegalStateException> { routes.get("/gallery/shot/example.png") { accepted } }
    }

    @Test fun `그림 패턴은 등록할 때만 기존 경로와 겹치는지 검사한다`() {
        val routes = Routes()
        routes.get("/gallery/shot/example.png") { accepted }
        routes.getFiles("/gallery/shot/", ".jpg") { accepted }
        routes.getFiles("/other/", ".png") { accepted }
        assertThrows<IllegalStateException> { routes.getFiles("/gallery/shot/", ".png") { accepted } }
        assertThrows<IllegalStateException> { routes.getFiles("/other/nested/", "preview.png") { accepted } }
    }
}
