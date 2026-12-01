package prevue

import java.util.Locale

fun localeSensitive(number: Double, count: Int) = listOf(
    "%.2f".format(number), // 잡는다 FormatWithoutLocale
    String.format("%d", count), // 잡는다 FormatWithoutLocale
    "%,d".format(count), // 잡는다 FormatWithoutLocale
    "%.2f".format(Locale.ROOT, number),
    String.format(Locale.ROOT, "%.2f", number),
    "%04x".format(count),
)
