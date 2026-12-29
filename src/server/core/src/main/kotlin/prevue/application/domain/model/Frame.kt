package prevue.application.domain.model

class Frame(val changed: Boolean, val idle: Boolean, val image: Bitmap?, val handlerQueue: Int, val choreographerQueue: Int, val ms: Long)
