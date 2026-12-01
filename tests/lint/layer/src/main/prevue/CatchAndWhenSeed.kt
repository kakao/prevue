package prevue

fun catchFailure(action: () -> Unit) {
    try {
        action()
    } catch (_: IllegalArgumentException) // 잡는다 UndocumentedEmptyCatch
    {
    }
    try {
        action()
    } catch (_: IllegalArgumentException) {} // Already reported by the caller.
    try {
        action()
    } catch (failure: IllegalArgumentException) {
        println(failure)
    }
}

fun unknownAction(type: String, press: () -> Unit, release: () -> Unit) {
    when (type) {
        "press" -> press()
        else -> { // 잡는다 StringWhenDefault
            press()
            release()
        }
    }
}

fun unknownNumber(number: Int) = when (number) {
    1 -> "one"
    else -> "other"
}

fun knownFallback(type: String) = when (type) {
    "press" -> "press"
    else -> null
}

fun textFallback(type: String) = when (type) {
    "press" -> "press"
    else -> "fallback"
}

enum class FallbackChoice { Press, Unit }

fun namedFallback(type: String) = when (type) {
    "press" -> FallbackChoice.Press
    else -> FallbackChoice.Unit // 잡는다 StringWhenDefault
}

fun rejectUnknown(type: String) = when (type) {
    "press" -> "press"
    else -> error("unknown: $type")
}

fun reportUnknown(type: String, report: (String) -> String) = when (type) {
    "press" -> "press"
    else -> report("unknown: $type")
}
