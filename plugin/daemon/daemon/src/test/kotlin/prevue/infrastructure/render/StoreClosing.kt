package prevue.infrastructure.render

internal suspend inline fun <R> RenderArtifactStore.closing(block: (RenderArtifactStore) -> R): R =
    try { block(this) } finally { close() }
