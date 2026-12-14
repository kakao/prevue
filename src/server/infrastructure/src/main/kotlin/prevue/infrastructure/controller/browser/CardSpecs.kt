package prevue.infrastructure.controller.browser

import prevue.application.domain.model.Phrase
import prevue.application.domain.model.SystemBars
import prevue.application.domain.model.Verbatim
import prevue.application.domain.model.phrase
import kotlin.math.roundToInt

internal data class CardSpec(val kind: String, val text: Phrase) {
    constructor(kind: String, text: String) : this(kind, Verbatim(text))
}

internal data class DpSize(val width: Double?, val height: Double?, val guess: Boolean)

internal object CardSpecs {
    private const val DEFAULT_DPI = 420.0
    private const val UI_MODE_NIGHT_MASK = 0x30
    private const val UI_MODE_NIGHT_YES = 0x20

    fun of(params: Map<String, String>, widthPx: Int?, heightPx: Int?): List<CardSpec> {
        val out = ArrayList<CardSpec>()
        val device = params["device"].orEmpty()
        size(params, device, widthPx, heightPx)?.let { out += CardSpec("size", it) }
        if (device.startsWith("id:")) out += CardSpec("device", device.removePrefix("id:"))
        params["uiMode"]?.toIntOrNull()?.let { if (it and UI_MODE_NIGHT_MASK == UI_MODE_NIGHT_YES) out += CardSpec("dark", phrase("spec.dark")) }
        params["fontScale"]?.toDoubleOrNull()?.takeIf { it != 1.0 }?.let { out += CardSpec("font", "${trim(it)}×") }
        params["locale"]?.takeIf { it.isNotBlank() }?.let { out += CardSpec("locale", it) }
        params["apiLevel"]?.toIntOrNull()?.let { out += CardSpec("api", "API $it") }
        if (SystemBars.of(params) is SystemBars.Shown) out += CardSpec("systemUi", phrase("spec.systemUi"))
        return out
    }

    private fun size(params: Map<String, String>, device: String, widthPx: Int?, heightPx: Int?): String? {
        val w = params["widthDp"]?.toIntOrNull()
        val h = params["heightDp"]?.toIntOrNull()
        if (w != null && h != null) return "$w×$h"
        if (device.startsWith("id:")) return null
        val spec = specOf(device)
        val dpi = spec["dpi"]?.toDoubleOrNull() ?: DEFAULT_DPI
        val sw = dp(spec["width"], dpi)
        val sh = dp(spec["height"], dpi)
        if (sw != null && sh != null) return if (spec["orientation"] == "landscape" && sw < sh) "$sh×$sw" else "$sw×$sh"
        if (widthPx == null || heightPx == null) return null
        val k = dpi / 160.0
        return "${(widthPx / k).roundToInt()}×${(heightPx / k).roundToInt()}"
    }

    fun pxPerDp(params: Map<String, String>): Double? {
        val device = params["device"].orEmpty()
        if (device.startsWith("id:")) return null
        return (specOf(device)["dpi"]?.toDoubleOrNull() ?: DEFAULT_DPI) / 160.0
    }

    fun dpSize(params: Map<String, String>, widthPx: Int?, heightPx: Int?): DpSize {
        val device = params["device"].orEmpty()
        val named = device.startsWith("id:")
        val spec = specOf(device)
        val dpi = spec["dpi"]?.toDoubleOrNull() ?: DEFAULT_DPI
        if (widthPx != null && heightPx != null) {
            val k = dpi / 160.0
            return DpSize(round2(widthPx / k), round2(heightPx / k), named)
        }
        val sw = dpOf(spec["width"], dpi)
        val sh = dpOf(spec["height"], dpi)
        val turn = spec["orientation"] == "landscape" && sw != null && sh != null && sw < sh
        return DpSize(
            params["widthDp"]?.toDoubleOrNull() ?: if (turn) sh else sw,
            params["heightDp"]?.toDoubleOrNull() ?: if (turn) sw else sh,
            named,
        )
    }

    private fun specOf(device: String): Map<String, String> = if (device.startsWith("spec:")) device.removePrefix("spec:").split(',')
        .mapNotNull { kv -> kv.split('=', limit = 2).takeIf { it.size == 2 }?.let { it[0].trim() to it[1].trim() } }.toMap() else emptyMap()

    private fun dp(v: String?, dpi: Double): Int? = dpOf(v, dpi)?.roundToInt()

    private fun dpOf(v: String?, dpi: Double): Double? = when {
        v == null -> null
        v.endsWith("dp") -> v.removeSuffix("dp").toDoubleOrNull()
        v.endsWith("px") -> v.removeSuffix("px").toDoubleOrNull()?.let { it / (dpi / 160.0) }
        else -> v.toDoubleOrNull()
    }

    private fun round2(d: Double) = Math.round(d * 100) / 100.0

    private fun trim(d: Double) = if (d == d.toLong().toDouble()) d.toLong().toString() else d.toString()
}
