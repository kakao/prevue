package prevue.infrastructure.dump

import java.awt.Color
import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Locale
import javax.imageio.ImageIO
import prevue.common.runCatchingCancellable

internal class AppIdentity(private val manifests: List<File>, resDirs: List<File>) {
    private val dirs = resDirs.filter { it.isDirectory }

    private fun attr(name: String): String? = manifests.asSequence().filter { it.isFile }
        .mapNotNull { Regex("""<application\b[^>]*>""").find(it.readText())?.value }
        .mapNotNull { Regex("""android:$name="([^"]+)"""").find(it)?.groupValues?.get(1) }
        .firstOrNull()

    val name: String? by lazy {
        val v = attr("label") ?: return@lazy null
        if (v.startsWith("@string/")) string(v.removePrefix("@string/")) else v
    }

    val icon: ByteArray? by lazy {
        val ref = attr("icon")?.removePrefix("@")?.split('/')
        val (type, base) = if (ref?.size == 2) ref[0] to ref[1] else "mipmap" to "ic_launcher"
        for (n in listOf(base, "${base}_round").distinct()) {
            val img = adaptive(n) ?: bitmap(type, n)?.let { scaled(it, SIZE) }
            if (img != null) return@lazy ByteArrayOutputStream().also { ImageIO.write(img, "png", it) }.toByteArray()
        }
        null
    }

    private fun string(name: String): String? {
        val pattern = Regex("""<string name="$name"[^>]*>(.*?)</string>""", RegexOption.DOT_MATCHES_ALL)
        val lang = Locale.getDefault().language
        for (qualified in listOf("values-$lang", "values")) {
            val hit = dirs.asSequence().map { File(it, qualified) }.filter { it.isDirectory }
                .flatMap { it.listFiles { f -> f.extension == "xml" }.orEmpty().asSequence() }
                .mapNotNull { pattern.find(it.readText())?.groupValues?.get(1) }.firstOrNull()
            if (hit != null) return hit.trim().removeSurrounding("\"").replace("\\'", "'").replace("&amp;", "&").takeIf { !it.startsWith("@") }
        }
        return null
    }

    private fun adaptive(name: String, size: Int = SIZE): BufferedImage? {
        val xml = dirs.asSequence().flatMap { d -> d.listFiles { f -> f.isDirectory && f.name.startsWith("mipmap-anydpi") }.orEmpty().asSequence() }
            .map { File(it, "$name.xml") }.firstOrNull { it.isFile }?.readText() ?: return null
        fun ref(tag: String) = Regex("""<$tag[^>]*android:drawable="@(\w+)/(\w+)"""").find(xml)?.destructured
        val (fgType, fgName) = ref("foreground") ?: return null
        val fg = bitmap(fgType, fgName) ?: return null
        val out = BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB)
        val g = out.createGraphics()
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC)
        val full = size * 108 / 72
        val at = -(full - size) / 2
        ref("background")?.let { (type, n) ->
            if (type == "color") color(n)?.let { g.color = it; g.fillRect(0, 0, size, size) }
            else bitmap(type, n)?.let { g.drawImage(it, at, at, full, full, null) }
        }
        g.drawImage(fg, at, at, full, full, null)
        g.dispose()
        return out
    }

    private fun bitmap(type: String, name: String): BufferedImage? {
        if (type != "mipmap" && type != "drawable") return null
        for (density in DENSITY) for (d in dirs) {
            val hit = d.listFiles { f -> f.isDirectory && f.name.startsWith("$type-$density") }.orEmpty()
                .map { File(it, "$name.png") }.firstOrNull { it.isFile } ?: continue
            return runCatchingCancellable { ImageIO.read(hit) }.getOrNull() ?: continue
        }
        return null
    }

    private fun color(name: String, hops: Int = 2): Color? {
        val pattern = Regex("""<color name="$name"[^>]*>\s*([^<\s]+)\s*</color>""")
        val v = dirs.asSequence()
            .flatMap { d -> d.listFiles { f -> f.isDirectory && (f.name == "values" || f.name.startsWith("values-v")) }.orEmpty().asSequence() }
            .flatMap { it.listFiles { f -> f.extension == "xml" }.orEmpty().asSequence() }
            .mapNotNull { pattern.find(it.readText())?.groupValues?.get(1) }.firstOrNull() ?: return null
        if (v.startsWith("@color/")) return if (hops > 0) color(v.removePrefix("@color/"), hops - 1) else null
        val hex = v.removePrefix("#")
        val argb = when (hex.length) {
            6 -> 0xFF000000.toInt() or hex.toInt(16)
            8 -> hex.toLong(16).toInt()
            3 -> 0xFF000000.toInt() or hex.map { "$it$it" }.joinToString("").toInt(16)
            else -> return null
        }
        return Color(argb, true)
    }

    private companion object {
        const val SIZE = 128
        val DENSITY = listOf("xxxhdpi", "xxhdpi", "xhdpi", "hdpi", "mdpi")
    }

    private fun scaled(src: BufferedImage, size: Int): BufferedImage {
        val out = BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB)
        val g = out.createGraphics()
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC)
        g.drawImage(src, 0, 0, size, size, null)
        g.dispose()
        return out
    }
}
