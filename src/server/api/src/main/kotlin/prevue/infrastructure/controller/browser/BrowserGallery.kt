package prevue.infrastructure.controller.browser

import prevue.infrastructure.controller.http.GALLERY_SHOT
import prevue.domain.model.GalleryShot
import dev.zacsweers.metro.Inject
import java.io.File
import prevue.domain.model.SourceId
import prevue.application.service.GalleryCards

@Inject
internal class BrowserGallery(
    private val cards: GalleryCards,
) {
    suspend fun card(path: String): Map<String, Any?>? = cards.draw(path)?.toJson()

    fun image(id: String): File? = cards.image(id)?.let { File(it.absolutePath) }

    fun keptOf(file: SourceId): Map<String, Any?>? = cards.cached(file)?.toJson()

    private fun GalleryCards.Card.toJson(): Map<String, Any?> = mapOf(
        "sheets" to sheets,
        "front" to front.map { mapOf("i" to it.index, "name" to it.name, "variant" to it.variant, "image" to it.toImage()) },
        "failure" to failure?.toJson(),
    )
}

private fun GalleryShot.toImage(): Map<String, Any?> =
    mapOf("url" to GALLERY_SHOT.replace("{id}", id) + "?t=$drawnAt", "w" to width, "h" to height, "at" to drawnAt)
