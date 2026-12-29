package prevue.application.service

import prevue.application.port.LiveLook
import prevue.application.port.PendingRender

class SettledShot(
    val inputSeq: Long,
    val frameSeq: Long,
    val look: LiveLook,
    val stats: Map<String, Any?>,
    val settled: Boolean,
    val claimed: Boolean,
) {
    val pending: PendingRender get() = look.pending
    val frames get() = stats["frames"] as? Int ?: 0
}
