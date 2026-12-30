package prevue.application.port

import prevue.domain.model.TextEntry
import prevue.domain.model.Cover
import prevue.domain.model.LiveTree
import prevue.domain.model.Frame
import prevue.domain.model.ListState
import prevue.domain.model.Popup
import prevue.domain.model.PreviewSpec
import prevue.domain.model.RenderOutput
import prevue.domain.model.SemanticNode
import prevue.domain.model.ViewNode

fun interface LiveSessionFactory {
    suspend fun open(preview: PreviewSpec, interactive: Boolean, ownLoader: Boolean): LiveSession
}

class LiveLook(val pending: PendingRender, val tree: LiveTree) {
    val out: RenderOutput get() = pending.out
}

interface LiveSession {
    val preview: PreviewSpec
    val opened: PendingRender

    suspend fun touch(type: String, x: Int, y: Int)
    fun type(text: String): TextEntry
    fun scroll(x: Int, y: Int, dx: Float, dy: Float): Boolean
    fun tick(forceImage: Boolean = false, stepMs: Long? = null): Frame
    fun resize(next: PreviewSpec, widthDp: Int, heightDp: Int): Boolean
    suspend fun look(semantics: Boolean = false): LiveLook
    fun cover(target: ViewNode, x: Int, y: Int): Cover
    fun popupAt(x: Int, y: Int): Popup?
    fun lists(): List<ListState>
    fun semantics(): List<SemanticNode>
    suspend fun renderAt(ms: Long, frameMs: Long = 16): PendingRender
    suspend fun close()
}
