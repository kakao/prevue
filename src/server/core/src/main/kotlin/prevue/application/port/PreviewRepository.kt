package prevue.application.port

import prevue.domain.model.SourceId
import prevue.domain.model.PreviewSpec
import prevue.domain.model.SourceOutline

interface PreviewRepository {
    fun inFile(id: SourceId): List<PreviewSpec>
    fun outline(text: String, functions: Collection<String>): SourceOutline
}
