package prevue.application.port

import prevue.application.domain.model.RenderArtifact
import prevue.application.domain.model.RenderOutput

class RenderFiles(
    val image: RenderArtifact?, val tree: RenderArtifact?, val thumbnail: RenderArtifact? = image, val phases: Map<String, Long> = emptyMap(),
)

class PendingRender(val out: RenderOutput, private val files: suspend () -> RenderFiles) {
    init {
        require(out.image == null && out.tree == null && out.thumbnail == null) { "저장이 끝나기 전에 산출물 경로를 실었다: ${out.preview.previewId}" }
    }

    suspend fun written(): RenderOutput {
        val saved = files()
        return out.copy(image = saved.image, tree = saved.tree, thumbnail = saved.thumbnail, phases = out.phases + saved.phases)
    }

    fun changed(change: (RenderOutput) -> RenderOutput): PendingRender = PendingRender(change(out), files)
}
