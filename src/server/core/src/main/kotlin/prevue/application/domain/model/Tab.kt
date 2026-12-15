package prevue.application.domain.model

data class Tab(
    val key: String,
    val file: SourceFile,
    val params: Map<String, String>,
    val board: Board?,
    val stale: Boolean = false,
    val seenAtMs: Long,
    val vacant: Vacancy? = null,
)

enum class Vacancy { NO_PREVIEWS, DELETED }

class VacantTab(val tab: Tab) : IllegalArgumentException(
    "${tab.file.name} — " + if (tab.vacant == Vacancy.DELETED) "파일이 지워졌다" else "@Preview 함수가 없다(최상위 함수만 찾는다)",
)

enum class TabMove { OPENED, SWITCHED }

data class TabView(val key: String, val file: SourceFile, val module: String, val active: Boolean, val stale: Boolean, val vacant: Vacancy? = null,
                   val sourceSet: String? = null)

data class CloseResult(val closed: String, val active: String?, val tabs: List<TabView>)
