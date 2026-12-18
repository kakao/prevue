package prevue.infrastructure.controller.http

import prevue.application.domain.model.RenderArtifact

internal fun artifactUrl(file: RenderArtifact?, revision: Long?): String? =
    if (file == null || revision == null) null else "/${file.name}?t=$revision"
