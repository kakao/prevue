package prevue.application.port

import prevue.application.domain.model.RenderOutput
import prevue.application.domain.model.KeptGallery
import prevue.application.domain.model.GalleryShot
import java.io.File

interface GalleryShots {
    suspend fun keep(file: File, sheets: Int, index: Int, out: RenderOutput): GalleryShot
    suspend fun fail(file: File, sheets: Int, index: Int)
    suspend fun forgetFailures()
    fun kept(file: File): KeptGallery?
    fun image(id: String): File?

    companion object {
        const val FRONT = 3
        const val TRY = 6
    }
}
