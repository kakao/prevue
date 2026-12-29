package prevue.application.service

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EngineAccessRuleTest {
    private companion object {
        val files by lazy { prevue.server.Sources.server() }
    }

    @Test fun `Core · 조립에서 엔진 포트를 쥐는 곳은 액터 · 프레임 루프 · status · 조립 시작뿐이다`() {
        assertTrue(files.size > 50, "본체를 못 찾았다 — 작업 디렉터리: ${File("").absolutePath}")
        assertEquals(
            listOf("application/service/Engine.kt", "application/service/LiveLoop.kt", "application/service/WorkspaceStatus.kt", "assembly/StartServer.kt"),
            EngineRule.holders(files),
        )
    }

    @Test fun `줄 밖의 엔진 접근은 파일별 허용 표를 따른다`() {
        assertEquals(emptyList<String>(), EngineRule.outOfQueue(files))
    }

    @Test fun `구체 엔진은 조립만 쥐고 조립 때 읽는 것만 읽는다`() {
        assertEquals(listOf("infrastructure/bindings/RenderBindings.kt"), EngineRule.concreteHolders(files))
    }

    @Test fun `일부러 넣은 위반을 잡는다`() {
        val planted = mapOf(
            "application/service/A.kt" to "class A(private val r: PreviewRenderer) { fun a() = r.show(p) }\n",
            "domain/model/D.kt" to "class D(private val r: PreviewRenderer)\n",
            "common/C.kt" to "class C(private val r: LiveSessionFactory)\n",
            "B.kt" to "class B(private val r: PreviewRenderer)\n",
            "application/service/WorkspaceStatus.kt" to "val s = engine.loaderGen + engine.codeChanged()\n",
            "assembly/StartServer.kt" to "renderer.protect { k }; renderer.buildChanged()\n",
            "infrastructure/bindings/RenderBindings.kt" to "val engine = RenderEngine(s, l, o)\nlog(engine.bootstrapMs); engine.codeChanged()\n",
            "infrastructure/bindings/RendererLoss.kt" to "engine.await().lost; engine.buildChanged()\n",
            "infrastructure/controller/http/HttpGateway.kt" to "// RenderEngine 은 액터가 쥔다\nclass HttpGateway(private val e: RenderEngine)\n",
        )
        assertEquals(listOf("B.kt", "application/service/A.kt", "common/C.kt", "domain/model/D.kt"), EngineRule.holders(planted))
        assertEquals(
            listOf("application/service/WorkspaceStatus.kt → codeChanged", "assembly/StartServer.kt → buildChanged", "infrastructure/bindings/RenderBindings.kt → codeChanged",
                "infrastructure/bindings/RendererLoss.kt → buildChanged"),
            EngineRule.outOfQueue(planted),
        )
        assertEquals(listOf("infrastructure/bindings/RenderBindings.kt", "infrastructure/controller/http/HttpGateway.kt"), EngineRule.concreteHolders(planted))
    }
}

object EngineRule {
    private val port = Regex("""\b(PreviewRenderer|LiveSessionFactory)\b""")
    private val observed = setOf("bootstrapMs", "loaderGen", "tasksOnLoader", "outputLocation", "outBytes", "outMaxBytes", "touchModeError")
    private val outside = mapOf(
        "application/service/WorkspaceStatus.kt" to (Regex("""\bengine\.(\w+)""") to observed),
        "assembly/StartServer.kt" to (Regex("""\brenderer\.(\w+)""") to setOf("protect")),
        "infrastructure/bindings/RenderBindings.kt" to (Regex("""\bengine\.(\w+)""") to setOf("bootstrapMs")),
        "infrastructure/bindings/RendererLoss.kt" to (Regex("""\bengine\.(\w+)""") to setOf("await")),
        "infrastructure/bindings/PortBindings.kt" to (Regex("""\bengine\.(\w+)""") to setOf("resources")),
    )
    private val concrete = Regex("""\bRenderEngine\b""")
    private fun code(text: String) = text.lineSequence().filterNot { it.trimStart().let { l -> l.startsWith("*") || l.startsWith("//") || l.startsWith("/*") } }

    fun concreteHolders(files: Map<String, String>): List<String> =
        files.filter { (path, text) -> !path.startsWith("infrastructure/render/") && code(text).any(concrete::containsMatchIn) }.keys.sorted()

    fun holders(files: Map<String, String>): List<String> =
        files.filter { (path, text) ->
            (core(path) || assembly(path)) && !path.startsWith("application/port/") && port.containsMatchIn(text)
        }.keys.sorted()

    private fun core(path: String) = prevue.server.Sources.CORE_PACKAGES.any { path.startsWith("$it/") }

    private fun assembly(path: String) = prevue.server.Sources.PACKAGES.none { path.startsWith("$it/") }

    fun outOfQueue(files: Map<String, String>): List<String> = outside.flatMap { (path, rule) ->
        val (access, allowed) = rule
        access.findAll(files[path].orEmpty()).map { it.groupValues[1] }.filter { it !in allowed }.map { "$path → $it" }.toList()
    }
}
