package prevue.domain.model

class LiveFrame(val seq: Long, val image: Bitmap, val rest: Boolean)

data class FrameReport(val stats: Map<String, Any?>, val trace: List<Map<String, Any?>>)
