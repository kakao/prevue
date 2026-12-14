package prevue.application.domain.model

import java.io.File

data class BuildChange(
    val own: List<File> = emptyList(),
    val deps: List<File> = emptyList(),
    val resources: List<File> = emptyList(),
    val buildFiles: List<File> = emptyList(),
    val outputsExist: Boolean,
) {
    val built: List<File> get() = own + deps
}

data class BuildNotice(val change: BuildChange, val done: Boolean)
