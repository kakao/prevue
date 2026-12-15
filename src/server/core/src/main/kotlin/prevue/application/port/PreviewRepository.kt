package prevue.application.port

import prevue.application.domain.model.SourceId
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.SourceOutline

interface PreviewRepository {
    fun inFile(id: SourceId): List<PreviewSpec>
    fun outline(text: String, functions: Collection<String>): SourceOutline
}
