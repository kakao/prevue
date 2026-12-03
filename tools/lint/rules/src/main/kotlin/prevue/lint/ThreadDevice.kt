package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.RequiresAnalysisApi
import dev.detekt.api.Rule
import org.jetbrains.kotlin.analysis.api.analyze
import org.jetbrains.kotlin.analysis.api.types.KaClassType
import org.jetbrains.kotlin.analysis.api.types.KaType
import org.jetbrains.kotlin.psi.KtAnnotationEntry
import org.jetbrains.kotlin.psi.KtCallExpression
import org.jetbrains.kotlin.psi.KtTypeReference

class ThreadDevice(config: Config) :
    Rule(config, "공유 상태는 액터나 StateFlow 스냅숏으로 두고, 스레드 장치는 JVM · 라이브러리 경계에만 둔다(D-89)"),
    RequiresAnalysisApi {
    override fun visitAnnotationEntry(annotationEntry: KtAnnotationEntry) {
        super.visitAnnotationEntry(annotationEntry)
        val fqName = analyze(annotationEntry) {
            (annotationEntry.typeReference?.type as? KaClassType)?.classId?.asSingleFqName()?.asString()
        }
        if (fqName in forbiddenAnnotations) {
            report(Finding(Entity.from(annotationEntry), description))
        }
    }

    override fun visitTypeReference(typeReference: KtTypeReference) {
        super.visitTypeReference(typeReference)
        val fqName = analyze(typeReference) { classFqName(typeReference.type) } ?: return
        if (isForbiddenType(fqName)) {
            report(Finding(Entity.from(typeReference), description))
        }
    }

    override fun visitCallExpression(expression: KtCallExpression) {
        super.visitCallExpression(expression)
        val matched = analyze(expression) {
            val call = functionName(expression)
            val type = expression.expressionType?.let { classFqName(it) }
            (call != null && isForbiddenCall(call)) || (type != null && isForbiddenType(type))
        }
        if (matched) {
            report(Finding(Entity.from(expression), description))
        }
    }

    private fun org.jetbrains.kotlin.analysis.api.KaSession.classFqName(type: KaType): String? =
        (type.lowerBoundIfFlexible() as? KaClassType)?.classId?.asSingleFqName()?.asString()

    private companion object {
        val forbiddenAnnotations = setOf("kotlin.jvm.Volatile", "kotlin.jvm.Synchronized")
        val forbiddenCalls = setOf(
            "kotlin.synchronized",
            "kotlin.concurrent.thread",
            "kotlin.concurrent.timer",
            "kotlin.concurrent.fixedRateTimer",
            "kotlinx.coroutines.newSingleThreadContext",
            "kotlinx.coroutines.newFixedThreadPoolContext",
        )
        val forbiddenTypes = setOf(
            "java.lang.Thread",
            "java.lang.ThreadLocal",
            "java.lang.ClassValue",
            "java.util.Timer",
            "java.util.concurrent.CompletableFuture",
            "java.util.concurrent.CountDownLatch",
            "java.util.concurrent.Executor",
            "java.util.concurrent.Executors",
            "java.util.concurrent.ExecutorService",
            "java.util.concurrent.ScheduledExecutorService",
            "java.util.concurrent.ForkJoinPool",
            "java.util.concurrent.Semaphore",
            "java.util.concurrent.locks.ReentrantLock",
            "java.util.concurrent.locks.ReentrantReadWriteLock",
            "java.util.concurrent.locks.ReadWriteLock",
            "java.util.concurrent.locks.StampedLock",
        )

        fun isForbiddenCall(fqName: String): Boolean =
            fqName in forbiddenCalls ||
                fqName.startsWith("java.lang.Thread.") ||
                fqName.startsWith("java.util.concurrent.Executors.")

        fun isForbiddenType(fqName: String): Boolean =
            fqName in forbiddenTypes ||
                fqName.startsWith("java.util.concurrent.Concurrent") ||
                fqName.startsWith("java.util.concurrent.atomic.Atomic") ||
                fqName.startsWith("java.util.concurrent.CopyOnWrite") ||
                (fqName.startsWith("java.util.concurrent.") && fqName.endsWith("BlockingQueue"))
    }
}
