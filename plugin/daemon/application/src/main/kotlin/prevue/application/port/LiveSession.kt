package prevue.application.port

import prevue.application.domain.model.Bitmap
import prevue.application.domain.model.ListState
import prevue.application.domain.model.LiveTree
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.SemanticNode

fun interface LiveSessionFactory {
    suspend fun open(p: PreviewSpec, interactive: Boolean, ownLoader: Boolean): LiveSession
}

interface LiveSession {
    val preview: PreviewSpec
    val opened: RenderOutput

    suspend fun touch(type: String, x: Int, y: Int)
    fun type(text: String): String?
    fun scroll(x: Int, y: Int, dx: Float, dy: Float): Boolean
    fun tick(forceImage: Boolean = false, stepMs: Long? = null): Frame
    fun resize(next: PreviewSpec, widthDp: Int, heightDp: Int, draft: Boolean = false): Boolean
    suspend fun look(semantics: Boolean = false): Look
    fun lists(): List<ListState>
    fun semantics(): List<SemanticNode>
    suspend fun renderAt(ms: Long, frameMs: Long = 16): RenderOutput
    suspend fun close()

    class Look(val out: RenderOutput, val tree: LiveTree)
}

class Frame(val changed: Boolean, val idle: Boolean, val image: Bitmap?, val handlerQueue: Int, val choreographerQueue: Int, val ms: Long)
