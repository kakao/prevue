package prevue.infrastructure.controller.http

import kotlinx.coroutines.flow.Flow

public sealed interface HttpReply {
    public class Json internal constructor(internal val code: Int, internal val value: Any?) : HttpReply
    public class Bytes internal constructor(
        internal val code: Int, internal val type: String, internal val cache: String, internal val content: ByteArray,
    ) : HttpReply
    public class Empty internal constructor(internal val code: Int) : HttpReply
    public class Stream internal constructor(internal val type: String, internal val writes: Flow<List<ByteArray>>) : HttpReply
}
