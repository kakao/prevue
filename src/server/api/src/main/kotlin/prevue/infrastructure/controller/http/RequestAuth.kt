package prevue.infrastructure.controller.http

import com.sun.net.httpserver.HttpExchange
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.HexFormat
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import prevue.application.lang.MonotonicClock

public fun interface RequestAccess {
    public suspend fun authenticate(exchange: HttpExchange, port: Int): HttpExchange?
}

internal class Signer(secret: String) {
    private val key = SecretKeySpec(HexFormat.of().parseHex(secret).also { require(it.size == 32) }, "HmacSHA256")

    fun sign(prefix: String, bytes: ByteArray = byteArrayOf()): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(key)
        mac.update(prefix.toByteArray())
        return HexFormat.of().formatHex(mac.doFinal(bytes))
    }

    fun matches(value: String, prefix: String, bytes: ByteArray = byteArrayOf()): Boolean =
        MessageDigest.isEqual(sign(prefix, bytes).toByteArray(), value.toByteArray())
}

public class RequestAuth(cli: String, viewer: String, private val clock: MonotonicClock) : RequestAccess {
    private val agent = Signer(cli)
    private val browser = Signer(viewer)
    private val random = SecureRandom()
    private val challenges = LinkedHashMap<String, Long>()

    private val lock = Mutex()

    private suspend fun issue(): String {
        val id = HexFormat.of().formatHex(ByteArray(32).also(random::nextBytes))
        lock.withLock {
            if (challenges.size >= 4096) challenges.remove(challenges.keys.first())
            challenges[id] = clock.nowNs()
        }
        return id
    }

    override suspend fun authenticate(exchange: HttpExchange, port: Int): HttpExchange? {
        val viewer = exchange.requestURI.toString() == VIEWER
        val signer = if (viewer) browser else agent
        val headers = exchange.requestHeaders
        val nonce = headers.getFirst("X-Prevue-Challenge")
        if (nonce != null && HEX.matches(nonce) && (viewer || exchange.requestURI.toString() == "/server")) {
            val challenge = issue()
            val proof = signer.sign("hello\n$port\n$nonce\n$challenge")
            val answer = "$challenge:$proof".toByteArray()
            exchange.responseHeaders.add("Cache-Control", "no-store")
            exchange.sendResponseHeaders(200, answer.size.toLong())
            exchange.responseBody.use { it.write(answer) }
            return null
        }
        val proof = headers.getFirst("X-Prevue-Proof").orEmpty()
        val challenge = proof.substringBefore(':')
        val issued = lock.withLock { challenges.remove(challenge) }
        if (issued == null || clock.nowNs() - issued > 10_000_000_000L) return refuse(exchange)
        val bytes = exchange.requestBody.readNBytes(4_194_305)
        val prefix = "request\n$port\n$challenge\n${exchange.requestMethod}\n${exchange.requestURI}\n"
        if (bytes.size > 4_194_304 || !signer.matches(proof.substringAfter(':'), prefix, bytes)) return refuse(exchange)
        return SignedExchange(exchange, signer, challenge, bytes, viewer)
    }

    private fun refuse(exchange: HttpExchange): HttpExchange? {
        if (exchange.requestURI.path == "/" && exchange.requestMethod == "GET") {
            val page = ("이 탭은 인증되지 않았어요. 에이전트에게 Prevue 뷰어를 다시 열어 달라고 요청하세요. " +
                "This tab is not authenticated. Ask your agent to reopen the Prevue viewer.").toByteArray()
            exchange.responseHeaders.add("Content-Type", "text/plain; charset=utf-8")
            exchange.responseHeaders.add("Cache-Control", "no-store")
            exchange.sendResponseHeaders(401, page.size.toLong())
            exchange.responseBody.use { it.write(page) }
        } else exchange.json(401, mapOf("ok" to false, "error" to "Authentication required. Update Prevue and reopen the viewer."))
        return null
    }

    internal companion object {
        const val VIEWER = "/viewer/request"
        private val HEX = Regex("[0-9a-f]{64}")
    }
}
