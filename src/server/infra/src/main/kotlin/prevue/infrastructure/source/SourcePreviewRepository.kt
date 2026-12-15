package prevue.infrastructure.source

import java.io.File
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.SourceOutline
import prevue.application.domain.model.SourceId
import prevue.application.port.PreviewRepository

internal class SourcePreviewRepository(classPath: List<String>) : PreviewRepository {
    private val multiPreview = MultiPreview(classPath)

    fun inFile(file: File): List<PreviewSpec> = PreviewLocator.fromFile(file, multiPreview)

    override fun inFile(id: SourceId): List<PreviewSpec> = PreviewLocator.fromFile(File(id.location), multiPreview, id)

    override fun outline(text: String, functions: Collection<String>): SourceOutline = ComposableCalls.outline(text, functions)
}
