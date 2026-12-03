package prevue

fun catchingSeed(work: () -> Int): List<Any> {
    val plain = runCatching { work() } // 잡는다 ForbiddenMethodCall/catching
    val passed = runCatching(work) // 잡는다 ForbiddenMethodCall/catching
    val received = "seed".runCatching { length } // 잡는다 ForbiddenMethodCall/catching
    val reference: (() -> Int) -> Result<Int> = ::runCatching // 잡는다 ForbiddenMethodCall/catching
    val recovered = plain.recoverCatching { 0 } // 잡는다 ForbiddenMethodCall/catching
    val mapped = plain.mapCatching { it + 1 } // 잡는다 ForbiddenMethodCall/catching
    val kept = plain.recover { 0 }.map { it + 1 }
    return listOf(passed, received, reference, recovered, mapped, kept)
}
