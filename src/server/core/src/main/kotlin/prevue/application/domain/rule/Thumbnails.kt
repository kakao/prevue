package prevue.application.domain.rule

object Thumbnails {
    const val WIDTH = 480

    fun height(width: Int, height: Int): Int = maxOf(1, Math.round(height.toDouble() * WIDTH / width).toInt())

    fun original(at: Int, width: Int): Int = if (width > WIDTH) Math.round(at.toDouble() * width / WIDTH).toInt() else at
}
