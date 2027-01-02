package prevue.application.port

import prevue.domain.model.RenderOutput
import prevue.domain.model.KeptGallery
import prevue.domain.model.GalleryShot
import prevue.domain.model.SourceId
import prevue.domain.model.RenderArtifact

interface GalleryShots {
    fun interface Failure {
        suspend fun forget()
    }

    suspend fun keep(file: SourceId, sheets: Int, index: Int, out: RenderOutput): GalleryShot
    suspend fun fail(file: SourceId, sheets: Int, index: Int): Failure
    suspend fun forgetFailures()
    fun kept(file: SourceId): KeptGallery?
    fun image(id: String): RenderArtifact?

    companion object {
        const val FRONT = 3
        const val TRY = 6
    }
}
