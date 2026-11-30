package prevue.daemon

import prevue.infrastructure.render.RenderEngine

internal suspend inline fun <R> RenderEngine.closing(block: (RenderEngine) -> R): R =
    try { block(this) } finally { close() }
