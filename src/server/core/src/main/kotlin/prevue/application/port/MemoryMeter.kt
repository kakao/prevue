package prevue.application.port

// 외부: layoutlib의 네이티브 메모리는 JVM 힙에 잡히지 않아 프로세스 RSS로 측정한다.
fun interface MemoryMeter {
    fun rssMb(): Long?
}
