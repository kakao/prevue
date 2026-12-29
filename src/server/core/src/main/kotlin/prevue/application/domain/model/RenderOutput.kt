package prevue.application.domain.model

enum class FailureKind {
    COMPILE, NOT_FOUND, DI, ANDROID_VIEW, TIMEOUT, EXCEPTION,
    LINKAGE,
}

data class RenderArtifact(val absolutePath: String, val name: String)

data class RenderOutput(
    val ok: Boolean,
    val preview: PreviewSpec,
    val image: RenderArtifact?,
    val tree: RenderArtifact?,
    val width: Int,
    val height: Int,
    val taskMs: Long,
    val renderMs: Long,
    val status: String,
    val failure: FailureKind?,
    val message: Phrase?,
    val freshLoader: Boolean,
    val warnings: List<String> = emptyList(),
    val phases: Map<String, Long> = emptyMap(),
    val pixels: Long? = null,
    val reopensToResize: Boolean = false,
    val thumbnail: RenderArtifact? = image,
)
