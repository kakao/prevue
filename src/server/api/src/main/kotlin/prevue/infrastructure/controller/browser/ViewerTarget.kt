package prevue.infrastructure.controller.browser

public class ViewerTarget internal constructor(
    app: () -> Pair<String?, ByteArray?>,
    internal val version: String?,
    internal val branch: (() -> String?)?,
    internal val reveal: (() -> Unit)?,
) {
    internal val identity by lazy(app)
}
