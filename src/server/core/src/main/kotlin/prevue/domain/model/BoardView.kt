package prevue.domain.model

data class BoardView(
    val file: SourceFile, val focus: Int, val gen: Int, val cards: List<CardView>, val previews: List<PreviewSpec>,
    val needsGradleBuild: Boolean = false,
)

data class CardView(
    val index: Int,
    val previewId: String,
    val fqn: String,
    val name: String,
    val params: Map<String, String>,
    val gen: Int,
    val stale: Boolean,
    val rendered: Boolean,
    val paramIndex: Int,
    val paramCount: Int,
    val paramLabel: String?,
    val ok: Boolean?,
    val failure: FailureKind?,
    val message: Phrase?,
    val width: Int?,
    val height: Int?,
    val artifactRevision: Long?,
    val image: RenderArtifact?,
    val tree: RenderArtifact?,
    val taskMs: Long?,
    val renderMs: Long?,
    val phases: Map<String, Long>?,
    val changed: Boolean = true,
    val thumbnail: RenderArtifact? = image,
)
