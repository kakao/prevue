package prevue.application.service

import prevue.application.domain.model.SourceId
import prevue.application.domain.model.ensure
import prevue.application.domain.model.phrase
import prevue.application.port.SourceFileRepository

internal fun SourceFileRepository.requireInProject(id: SourceId): SourceId {
    ensure(inProject(id)) { phrase("tabs.outside", "target" to id.location) }
    return id
}
