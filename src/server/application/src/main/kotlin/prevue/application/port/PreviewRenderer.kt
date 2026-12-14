package prevue.application.port

import java.io.File
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import prevue.application.domain.model.Phrase
import prevue.application.domain.model.PreviewSpec

interface PreviewRenderer {
    suspend fun ready() {}
    suspend fun show(p: PreviewSpec, ownLoader: Boolean = false): RenderOutput
    suspend fun showAside(p: PreviewSpec, tree: Boolean = false): RenderOutput
    fun copyImage(out: RenderOutput, previewId: String): RenderOutput

    suspend fun codeChanged()
    suspend fun patchLiterals(owner: String, values: Map<String, Any>): Boolean
    fun dropLiterals(owners: Collection<String>)
    suspend fun buildChanged()
    fun forgetShapes()
    fun instances(p: PreviewSpec): List<String?>
    fun protect(keep: () -> Set<String>)
    suspend fun written(out: RenderOutput): RenderOutput
    suspend fun awaitWrites()
    fun discard(out: RenderOutput)
    fun lost(out: RenderOutput): Boolean

    val bootstrapMs: Long
    val loaderGen: Int
    val tasksOnLoader: Int
    val outDir: File
    val outBytes: Long
    val outMaxBytes: Long
    val touchModeError: String?
}

enum class FailureKind {
    COMPILE, NOT_FOUND, DI, ANDROID_VIEW, TIMEOUT, EXCEPTION,
    LINKAGE,
}

data class RenderOutput(
    val ok: Boolean,
    val preview: PreviewSpec,
    val image: File?,
    val tree: File?,
    val width: Int,
    val height: Int,
    val taskMs: Long,
    val renderMs: Long,
    val status: String,
    val failure: FailureKind?,
    val message: Phrase?,
    val freshLoader: Boolean,
    val warnings: List<String> = emptyList(),
    val written: Deferred<Map<String, Long>> = CompletableDeferred(emptyMap()),
    val phases: Map<String, Long> = emptyMap(),
    val pixels: Long? = null,
    val reopensToResize: Boolean = false,
)
