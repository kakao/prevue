package prevue.application.domain.model

import kotlin.math.roundToInt
private val DP_RANGE = 240..1600

sealed interface ScreenSize {
    val key: String

    fun applyTo(p: PreviewSpec): PreviewSpec

    data object Original : ScreenSize {
        override val key: String get() = "original"

        override fun applyTo(p: PreviewSpec): PreviewSpec = p
    }

    data class Dp(val widthDp: Int, val heightDp: Int) : ScreenSize {
        init {
            require(widthDp in DP_RANGE && heightDp in DP_RANGE) { "크기는 ${DP_RANGE.first}~${DP_RANGE.last}dp — ${widthDp}x$heightDp" }
        }

        override val key: String get() = "${widthDp}x$heightDp"

        override fun applyTo(p: PreviewSpec): PreviewSpec {
            if (p.systemBars is SystemBars.Shown) return deviceOfDp(p, widthDp, heightDp)
            return p.copy(params = p.params - SystemBars.DEVICE_POSTURE + ("widthDp" to "$widthDp") + ("heightDp" to "$heightDp"))
        }
    }

    data class Device(
        val model: DeviceModel,
        val folded: Boolean = false,
        val orientation: DeviceOrientation = model.panel(folded).orientation,
    ) : ScreenSize {
        init {
            require(!folded || model.cover != null) { "${model.label}은 접히지 않는다" }
            require(!model.panel(folded).fixed || orientation == model.panel(folded).orientation) {
                "${model.label}${if (folded) " 커버" else ""}는 ${model.panel(folded).orientation.key}로만 둔다 — 돌린 자세의 측정이 없다"
            }
        }

        val panel: Panel get() = model.panel(folded)
        val landscape: Boolean get() = (orientation != DeviceOrientation.PORTRAIT) != (panel.widthPx > panel.heightPx)
        val widthPx: Int get() = if (orientation == DeviceOrientation.PORTRAIT) minOf(panel.widthPx, panel.heightPx) else maxOf(panel.widthPx, panel.heightPx)
        val heightPx: Int get() = if (orientation == DeviceOrientation.PORTRAIT) maxOf(panel.widthPx, panel.heightPx) else minOf(panel.widthPx, panel.heightPx)
        val widthDp: Double get() = dp(widthPx)
        val heightDp: Double get() = dp(heightPx)
        val hingeDp: Double? get() = panel.hingePx?.let { dp(it) }
        val dpi: Int get() = panel.dpi
        val heldDegrees: Int get() = orientation.degrees - panel.orientation.degrees
        val folding: Device?
            get() = model.cover?.let {
                model.postures.filter { it.folded != folded }.firstOrNull { it.heldDegrees == heldDegrees }
                    ?: Device(model, !folded, DeviceOrientation.PORTRAIT)
            }
        val insetProfile: DeviceInsetProfile get() = DeviceInsets.of(this)
        override val key: String get() = listOfNotNull(
            model.id, "folded".takeIf { folded }, "land".takeIf { landscape }, "right".takeIf { orientation == DeviceOrientation.LANDSCAPE_RIGHT },
        ).joinToString("-")

        override fun applyTo(p: PreviewSpec): PreviewSpec {
            val rest = p.params - "widthDp" - "heightDp" + ("device" to deviceSpec(widthPx, heightPx, dpi)) + (SystemBars.DEVICE_POSTURE to key)
            if (p.systemBars is SystemBars.Shown) return p.copy(params = rest)
            return p.copy(params = rest + ("widthDp" to "${widthDp.roundToInt()}") + ("heightDp" to "${heightDp.roundToInt()}"))
        }

        private fun dp(px: Number): Double = Math.round(px.toDouble() * 160.0 / dpi * 100) / 100.0
    }

    companion object {
        val BAR: List<Device> = DeviceModel.entries.map { Device(it) }
        private const val DEFAULT_DPI = 420

        fun postureOf(key: String): Device? = DeviceModel.entries.asSequence().flatMap { it.postures }.firstOrNull { it.key == key }

        fun parse(size: String?, device: String?, folded: Boolean, orientation: String? = null): ScreenSize? {
            if (device != null) {
                require(size == null) { "size와 device는 하나만 준다" }
                val m = DeviceModel.entries.firstOrNull { it.id == device }
                    ?: throw IllegalArgumentException("기기는 ${DeviceModel.entries.joinToString(" · ") { it.id }} 중 하나 — $device")
                return if (orientation == null) Device(m, folded) else Device(m, folded, DeviceOrientation.parse(orientation))
            }
            require(!folded && orientation == null) { "접기 · 방향은 기기(device)에만 있다" }
            if (size == null) return null
            if (size == "original") return Original
            postureOf(size)?.let { return it }
            val m = Regex("""(\d+)\s*[x×]\s*(\d+)""").matchEntire(size)
                ?: throw IllegalArgumentException("크기는 original · <W>x<H> · 상태의 size.key 중 하나 — $size")
            return Dp(m.groupValues[1].toInt(), m.groupValues[2].toInt())
        }

        fun fixedScreen(spec: PreviewSpec): FixedScreen? {
            val (widthDp, heightDp) = if (spec.systemBars is SystemBars.Shown) barsDp(spec) ?: return null else plainDp(spec) ?: return null
            if (widthDp <= 0 || heightDp <= 0) return null
            val device = spec.params["device"]?.let { specKeys(it).filterKeys { key -> key !in SCREEN_KEYS }.toSortedMap().toString() }
            val rest = spec.params - "widthDp" - "heightDp" - "device" + listOfNotNull(device?.let { "device" to it })
            return FixedScreen(widthDp, heightDp, spec.copy(params = rest))
        }

        private fun plainDp(spec: PreviewSpec): Pair<Int, Int>? {
            if ("device" in spec.params) return null
            return (spec.params["widthDp"]?.toIntOrNull() ?: return null) to (spec.params["heightDp"]?.toIntOrNull() ?: return null)
        }

        private fun barsDp(spec: PreviewSpec): Pair<Int, Int>? {
            if (SystemBars.DEVICE_POSTURE in spec.params) return null
            val keys = specKeys(spec.params["device"]).takeIf { it.isNotEmpty() } ?: return null
            val density = (keys["dpi"]?.toIntOrNull() ?: return null) / 160.0
            fun dp(key: String) = keys[key]?.removeSuffix("px")?.toIntOrNull()?.let { (it / density).roundToInt() }
            return (dp("width") ?: return null) to (dp("height") ?: return null)
        }

        fun annotatedDpAsDevice(p: PreviewSpec): PreviewSpec {
            val w = p.params["widthDp"]?.toIntOrNull() ?: return p
            val h = p.params["heightDp"]?.toIntOrNull() ?: return p
            if (p.params["device"]?.startsWith("spec:") == false) return p
            return deviceOfDp(p, w, h)
        }

        private fun deviceOfDp(p: PreviewSpec, widthDp: Int, heightDp: Int): PreviewSpec {
            val keys = specKeys(p.params["device"])
            val dpi = keys["dpi"]?.toIntOrNull() ?: DEFAULT_DPI
            val k = dpi / 160.0
            val device = deviceSpec((widthDp * k).roundToInt(), (heightDp * k).roundToInt(), dpi, keys)
            return p.copy(params = p.params - "widthDp" - "heightDp" - SystemBars.DEVICE_POSTURE + ("device" to device))
        }

        private val SIZED_KEYS = setOf("width", "height", "dpi", "orientation")
        private val SCREEN_KEYS = setOf("width", "height", "orientation")

        private fun deviceSpec(widthPx: Int, heightPx: Int, dpi: Int, kept: Map<String, String> = emptyMap()): String {
            val turn = if (widthPx > heightPx) listOf("orientation=landscape") else emptyList()
            val rest = kept.filterKeys { it !in SIZED_KEYS }.map { (k, v) -> "$k=$v" }
            return (listOf("width=${widthPx}px", "height=${heightPx}px", "dpi=$dpi") + turn + rest).joinToString(",", prefix = "spec:")
        }

        private fun specKeys(device: String?): Map<String, String> = device?.takeIf { it.startsWith("spec:") }?.removePrefix("spec:")?.split(',')
            ?.map { it.split('=', limit = 2) }?.filter { it.size == 2 }?.associate { it[0].trim() to it[1].trim() }.orEmpty()
    }
}

data class FixedScreen(val widthDp: Int, val heightDp: Int, val rest: PreviewSpec)

enum class DeviceOrientation(val key: String, val degrees: Int) {
    PORTRAIT("portrait", 0), LANDSCAPE_LEFT("landscape-left", -90), LANDSCAPE_RIGHT("landscape-right", 90);

    companion object {
        fun parse(key: String): DeviceOrientation = entries.firstOrNull { it.key == key }
            ?: throw IllegalArgumentException("방향은 ${entries.joinToString(" · ") { it.key }} 중 하나 — $key")
    }
}

data class Panel(
    val widthPx: Int,
    val heightPx: Int,
    val dpi: Int,
    val hingePx: Double? = null,
    val fixed: Boolean = false,
    val face: PanelFace,
) {
    val orientation: DeviceOrientation
        get() = if (widthPx > heightPx) DeviceOrientation.LANDSCAPE_LEFT else DeviceOrientation.PORTRAIT
}

internal fun DeviceModel.panelOf(folded: Boolean): Panel = if (folded) requireNotNull(cover) { "${label}은 접히지 않는다" } else open

internal fun DeviceModel.posturesOf(): List<ScreenSize.Device> = DeviceOrientation.entries.flatMap { orientation ->
    listOfNotNull(false, true.takeIf { cover != null }).filter { folded -> panel(folded).let { !it.fixed || it.orientation == orientation } }
        .map { folded -> ScreenSize.Device(this, folded, orientation) }
}
