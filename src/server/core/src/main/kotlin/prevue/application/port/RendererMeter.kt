package prevue.application.port

interface RendererMeter {
    val bootstrapMs: Long
    val loaderGen: Int
    val tasksOnLoader: Int
    val outputLocation: String
    val outBytes: Long
    val outMaxBytes: Long
    val touchModeError: String?
}
