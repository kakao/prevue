package prevue.application.domain.model

import java.io.File

data class PreviewFile(
    val file: File, val module: String, val mtimeMs: Long, val functions: List<String>, val calls: Map<String, List<String>>,
    val fqns: Map<String, String> = emptyMap(),
)

data class ComposableDefinition(val file: File, val module: String)

data class PreviewIndex(
    val files: List<PreviewFile>,
    val composables: Map<String, List<ComposableDefinition>>,
    val innerComposables: Map<String, List<ComposableDefinition>>,
)

data class ComposablePreview(val fqn: String, val function: String, val file: File, val module: String)

data class ComposablePreviews(val name: String, val definitions: List<ComposableDefinition>, val previews: List<ComposablePreview>)

data class SourceOutline(val composables: List<String>, val calls: Map<String, List<String>>, val innerComposables: List<String>)
