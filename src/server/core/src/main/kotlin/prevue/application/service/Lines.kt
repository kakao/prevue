package prevue.application.service

import prevue.application.domain.model.SourceId

internal object Lines {
    fun of(files: List<SourceId>, text: (SourceId) -> String?): Int? =
        files.maxOfOrNull { f -> text(f)?.let(::count) ?: 0 }

    fun count(text: String): Int = text.count { it == '\n' } + if (text.isEmpty() || text.endsWith('\n')) 0 else 1
}
