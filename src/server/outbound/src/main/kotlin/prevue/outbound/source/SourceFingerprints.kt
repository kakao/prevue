package prevue.outbound.source

import java.io.File
import java.nio.file.Files
import java.security.MessageDigest
import java.util.Base64
import kotlinx.coroutines.flow.MutableStateFlow
import prevue.common.runCatchingCancellable

internal fun fingerprint(bytes: ByteArray): String =
    Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(bytes))

internal fun File.sourceFingerprint(): String? = runCatchingCancellable { fingerprint(readBytes()) }.getOrNull()

internal class PreparedOutput(val output: File, val marker: File, val stamp: String, val sources: Map<String, String>) {
    fun current(): Boolean = runCatchingCancellable {
        Files.getLastModifiedTime(marker.toPath()).to(java.util.concurrent.TimeUnit.NANOSECONDS).toString() == stamp
    }.getOrDefault(false)

    companion object {
        fun read(records: Any?): List<PreparedOutput> = (records as? Map<*, *>).orEmpty().map { (path, value) ->
            val record = value as Map<*, *>
            val inputs = (record["sources"] as Map<*, *>).entries.associate { (file, hash) -> file as String to hash as String }
            PreparedOutput(File(path as String), File(record["marker"] as String), record["stamp"] as String, inputs)
        }
    }
}

internal class SourceFingerprints(private val overlay: File, outputs: List<PreparedOutput>) {
    private val prepared = buildMap {
        outputs.forEach { output -> output.sources.keys.forEach { putIfAbsent(it, output) } }
    }
    private val published = MutableStateFlow<Map<String, String>>(emptyMap())

    fun publish(sources: Map<String, String>) { published.value = sources }

    fun matches(path: String, artifact: File? = null, hash: () -> String?): Boolean? {
        published.value[path]?.let { expected ->
            if (artifact != null && !artifact.isUnder(overlay)) return false
            return expected.isNotEmpty() && expected == hash()
        }
        val build = prepared[path] ?: return null
        if (artifact != null && artifact != build.output && !artifact.isUnder(build.output)) return false
        if (!build.current()) return null
        return build.sources.getValue(path) == hash()
    }
}
