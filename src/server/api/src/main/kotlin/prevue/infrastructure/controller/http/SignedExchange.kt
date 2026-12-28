package prevue.infrastructure.controller.http

import com.sun.net.httpserver.HttpExchange
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.URI
import prevue.infrastructure.json.Json

internal class SignedExchange(
    private val source: HttpExchange,
    private val signer: Signer,
    private val challenge: String,
    raw: ByteArray,
    viewer: Boolean,
) : HttpExchange() {
    private val envelope = if (viewer) Json.parse(raw.decodeToString()) as Map<*, *> else null
    private val target = if (viewer) URI.create(envelope?.get("path") as String) else source.requestURI
    private val method = if (viewer) envelope?.get("method") as String else source.requestMethod
    private val body = if (viewer) Json.str(envelope?.get("body")).byteInputStream() else raw.inputStream()
    private var output: OutputStream? = null
    override fun getRequestURI() = target
    override fun getRequestMethod() = method
    override fun getRequestBody(): InputStream = body
    override fun getRequestHeaders() = source.requestHeaders
    override fun getResponseHeaders() = source.responseHeaders
    override fun getResponseCode() = source.responseCode
    override fun getResponseBody(): OutputStream = checkNotNull(output)
    override fun getHttpContext() = source.httpContext
    override fun getRemoteAddress() = source.remoteAddress
    override fun getLocalAddress() = source.localAddress
    override fun getProtocol() = source.protocol
    override fun getPrincipal() = source.principal
    override fun getAttribute(name: String) = source.getAttribute(name)
    override fun setAttribute(name: String, value: Any?) = source.setAttribute(name, value)
    override fun setStreams(input: InputStream?, output: OutputStream?) = source.setStreams(input, output)
    override fun close() = source.close()

    override fun sendResponseHeaders(code: Int, length: Long) {
        responseHeaders.set("Cache-Control", "no-store")
        val prefix = "response\n$challenge\n$code\n"
        if (length > 0) {
            output = object : ByteArrayOutputStream() {
                override fun close() {
                    val bytes = toByteArray()
                    responseHeaders.set(REPLY, signer.sign(prefix, bytes))
                    source.sendResponseHeaders(code, bytes.size.toLong())
                    source.responseBody.use { it.write(bytes) }
                }
            }
        } else {
            responseHeaders.set(REPLY, signer.sign(prefix))
            source.sendResponseHeaders(code, length)
            if (length == 0L) output = SignedStream(source.responseBody, signer, challenge)
        }
    }

    private companion object {
        const val REPLY = "X-Prevue-Reply"
    }
}

private class SignedStream(out: OutputStream, private val signer: Signer, private val challenge: String) : OutputStream() {
    private val target = DataOutputStream(out)
    private var sequence = 0L

    override fun write(value: Int) = write(byteArrayOf(value.toByte()))
    override fun write(bytes: ByteArray, off: Int, len: Int) {
        val part = if (off == 0 && len == bytes.size) bytes else bytes.copyOfRange(off, off + len)
        target.writeInt(len)
        target.writeBytes(signer.sign("chunk\n$challenge\n${sequence++}\n", part))
        target.write(part)
    }
    override fun flush() = target.flush()
    override fun close() = target.close()
}
