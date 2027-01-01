package prevue.domain.model

data class Status(
    val module: ModuleInfo,
    val preview: PreviewSpec?,
    val shownBy: String,
    val shownAt: String,
    val board: BoardView?,
    val interactive: Boolean,
    val reloadPending: Boolean,
    val selection: Selection?,
    val tabs: List<TabView>,
    val renderModules: List<String>,
    val stale: Map<String, StaleReason>,
    val last: LastResult?,
    val engine: EngineStats,
    val watch: WatchStats?,
    val lastRenderMs: Long,
    val focusAttachedAt: Long? = null,
    val work: Work? = null,
    val lastShown: LastResult? = null,
    val boardFill: BoardFill? = null,
    val size: ScreenSize? = null,
    val systemUi: SystemUiState? = null,
    val deviceInsets: DeviceInsetState? = null,
    val postures: Map<ScreenSize, Shot> = emptyMap(),
    val kmp: Boolean = false,
    val inPlace: Boolean = false,
    val lastPrevious: Boolean = false,
)

data class WatchStats(val source: Map<String, Any?>, val build: Map<String, Any?>, val values: Map<String, Any?> = emptyMap())

data class EngineStats(
    val compilerWarm: Boolean,
    val bootstrapMs: Long,
    val loaderGen: Int,
    val tasksOnLoader: Int,
    val overlay: String,
    val out: String,
    val outBytes: Long,
    val outMaxBytes: Long,
    val touchModeError: String?,
    val heapUsedMb: Long,
    val heapMaxMb: Long,
    val rssMb: Long? = null,
)
