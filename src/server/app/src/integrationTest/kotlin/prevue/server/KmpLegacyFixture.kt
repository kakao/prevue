package prevue.server

import java.io.File

object KmpLegacyFixture {
    val dir: File? = PearlFixture.dir?.let { File(it.parentFile, "kmp-legacy") }

    val app: File get() = File(dir, "app/src/main/kotlin/com/example/legacy/MainActivity.kt")
    val badge: File get() = File(dir, "lib/src/commonMain/kotlin/com/example/legacy/lib/TierBadge.kt")
    val libSrc: File get() = File(dir, "lib/src")
    val paidRoot: File get() = File(libSrc, "androidPaid/kotlin")
    const val LIB = ":lib"
    const val PREVIEW = "com.example.legacy.lib.TierBadgeKt.TierBadgePreview"

    fun available(): Boolean = PearlFixture.available() && badge.isFile
}
