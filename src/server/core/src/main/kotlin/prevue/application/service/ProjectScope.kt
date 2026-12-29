package prevue.application.service

import prevue.domain.model.SourceId
import prevue.domain.model.ensure
import prevue.domain.model.phrase
import prevue.application.port.SourceFileRepository

internal fun SourceFileRepository.requireInProject(id: SourceId): SourceId {
    ensure(inProject(id)) { phrase("tabs.outside", "target" to id.location) }
    return id
}

internal fun SourceFileRepository.requireProjectSource(path: String): SourceId = requireInProject(identify(path))
