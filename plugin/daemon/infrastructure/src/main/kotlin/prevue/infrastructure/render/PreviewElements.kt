package prevue.infrastructure.render

import com.android.tools.render.StandaloneRenderModelModule
import com.android.tools.render.compose.ComposeScreenshot
import java.io.File
import prevue.application.domain.model.PreviewSpec
import prevue.application.lang.runCatchingCancellable

internal class PreviewElements(
    private val module: StandaloneRenderModelModule,
    overlay: File?,
    private val currentLoader: () -> ClassLoader?,
) {
    private val shapes = PreviewShapes()
    private val objectProviders = overlay?.let(::ObjectProviders)

    fun instances(p: PreviewSpec): List<String?> {
        if (p.methodParams.isEmpty()) return listOf(null)
        return shapes.instances(p) {
            val n = runCatchingCancellable { element(p).resolveXmlLayouts().count() }.getOrElse { 1 }.coerceAtLeast(1)
            ProviderValues.labels(module, p.methodParams.first()["provider"], n)
        }
    }

    fun element(p: PreviewSpec) =
        ComposeScreenshot(p.fqn, providerParams(p), p.params, p.previewId, "").toPreviewElement(module)

    private fun providerParams(p: PreviewSpec) = objectProviders?.swapped(p.methodParams, ::classBytes) ?: p.methodParams

    fun layouts(p: PreviewSpec, resolve: () -> List<String>): List<String> = shapes.layouts(p, resolve)

    fun codeChanged() { shapes.recount(); objectProviders?.forget() }

    fun forgetAll() { shapes.forgetAll(); objectProviders?.forget() }

    private fun classBytes(name: String): ByteArray? = runCatchingCancellable {
        val path = name.replace('.', '/') + ".class"
        currentLoader()?.getResourceAsStream(path)?.use { it.readBytes() } ?: ProviderValues.bytes(module, path)
    }.getOrNull()
}
