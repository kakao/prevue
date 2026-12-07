package prevue.application.domain.rule

import java.io.File

object Thumbnails {
    const val WIDTH = 720

    fun file(image: File): File = File(image.parent, image.name.removeSuffix(".png") + ".thumb.png")

    fun of(image: File?, width: Int): File? = image?.let { if (width > WIDTH) file(it) else it }

    fun height(width: Int, height: Int): Int = maxOf(1, Math.round(height.toDouble() * WIDTH / width).toInt())
}
