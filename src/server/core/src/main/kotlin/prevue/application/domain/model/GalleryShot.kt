package prevue.application.domain.model

class GalleryShot(val id: String, val index: Int, val name: String, val variant: String?, val width: Int, val height: Int, val drawnAt: Long)
class KeptGallery(val sheets: Int, val shots: List<GalleryShot>, val failedAt: Map<Int, Long>)
