package prevue.application.domain.model

class LiveLook(val out: RenderOutput, val tree: LiveTree)

class Frame(val changed: Boolean, val idle: Boolean, val image: Bitmap?, val handlerQueue: Int, val choreographerQueue: Int, val ms: Long)
