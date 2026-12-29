package prevue.application.domain.model

enum class ComposableOrigin(val key: String) {
    COMPOSE("compose"), PROJECT("project"), LIBRARY("library");

    companion object {
        fun of(key: String?): ComposableOrigin? = entries.firstOrNull { it.key == key }
    }
}
