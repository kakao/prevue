package prevue.application.domain.model

import java.io.File

class SourceChange(
    val files: List<File>, val mtimeMs: Long, val firedMs: Long, val firedNs: Long,
    val created: List<File> = emptyList(),
    val deleted: List<File> = emptyList(),
)
