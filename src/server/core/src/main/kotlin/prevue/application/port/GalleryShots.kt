package prevue.application.port

import prevue.application.domain.model.RenderOutput
import prevue.application.domain.model.KeptGallery
import prevue.application.domain.model.GalleryShot
import prevue.application.domain.model.SourceId
import prevue.application.domain.model.RenderArtifact

interface GalleryShots {
    suspend fun keep(file: SourceId, sheets: Int, index: Int, out: RenderOutput): GalleryShot
    suspend fun fail(file: SourceId, sheets: Int, index: Int)
    suspend fun forgetFailures()
    fun kept(file: SourceId): KeptGallery?
    fun image(id: String): RenderArtifact?

    companion object {
        const val FRONT = 3
        const val TRY = 6
    }
}
