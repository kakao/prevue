package prevue.application.port

import prevue.application.domain.model.RenderOutput
import java.io.File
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
