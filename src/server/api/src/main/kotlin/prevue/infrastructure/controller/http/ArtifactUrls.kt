package prevue.infrastructure.controller.http

import prevue.domain.model.RenderArtifact

internal fun artifactUrl(file: RenderArtifact?, revision: Long?): String? =
    if (file == null || revision == null) null else "/${file.name}?t=$revision"

internal const val STREAM_PATH = "/stream"
internal const val GALLERY_SHOT = "/gallery/shot/{id}.png"
