package prevue.application.domain.model

data class BuildChange(
    val own: List<BuildOutput> = emptyList(),
    val deps: List<BuildOutput> = emptyList(),
    val resources: List<String> = emptyList(),
    val buildFiles: List<String> = emptyList(),
    val outputsExist: Boolean,
) {
    val built: List<BuildOutput> get() = own + deps
}

data class BuildNotice(val change: BuildChange, val done: Boolean)
