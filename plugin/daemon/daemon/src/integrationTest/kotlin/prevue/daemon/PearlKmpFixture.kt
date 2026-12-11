package prevue.daemon

import java.io.File

object PearlKmpFixture {
    val dir: File? = PearlFixture.dir?.let { File(it.parentFile, "pearl-kmp") }

    private fun common(module: String, name: String) = File(dir, "$module/src/commonMain/kotlin/com/example/pearl/$module/$name")
    val app: File get() = File(dir, "app/src/main/kotlin/com/example/pearl/MainActivity.kt")
    val board: File get() = common("feature/pearl", "PearlPreviews.kt")
    val legacy: File get() = common("feature/pearl", "LegacyPreviews.kt")
    val filter: File get() = common("feature/pearl", "FilterScreen.kt")
    val expectActual: File get() = common("feature/pearl", "BackHandler.kt")
    val adaptive: File get() = common("feature/pearl", "AdaptivePreviews.kt")
    val noAndroid: File get() = File(dir, "feature/desktop/src/commonMain/kotlin/com/example/pearl/feature/desktop/MenuBoard.kt")
    const val LEGACY_CARDS = 3
    const val INCLUDED = ":components:ui:swatch"
    val includedCommon: File get() = File(dir, "components/ui/swatch/src/commonMain/kotlin")

    fun available(): Boolean = PearlFixture.available() && board.isFile

    fun copy(file: File, to: File): File =
        file.copyTo(File(to, "com/example/pearl/feature/pearl/${file.name}").apply { parentFile.mkdirs() }, overwrite = true).canonicalFile
}
