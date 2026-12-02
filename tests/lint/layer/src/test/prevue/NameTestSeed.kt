package prevue

fun nameTestSeed(opened: Long, watch: ((String, Long) -> Boolean) -> Unit) {
    watch { _, m -> m == opened } // 잡는다 MeaninglessName
    watch { _, mtime -> mtime == opened }
}
