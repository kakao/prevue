package kotlinx.coroutines;

import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.LockSupport;
import java.util.function.LongSupplier;

public final class SteppedTimeSource extends AbstractTimeSource {
    private static final String TIMER_THREAD = "kotlinx.coroutines.DefaultExecutor";
    private static final long BLOCKED_POLL_NS = 2_000_000L;

    private final AtomicLong now;
    private final LongSupplier real;
    private final Runnable due;
    private volatile Thread timers;
    private volatile boolean closed;
    private int blocked;
    private long blockedSince;

    public SteppedTimeSource(AtomicLong now, LongSupplier real, Runnable due) {
        this.now = now;
        this.real = real;
        this.due = due;
    }

    @Override public synchronized long nanoTime() {
        return blocked == 0 ? now.get() : now.get() + real.getAsLong() - blockedSince;
    }

    @Override public long currentTimeMillis() {
        return nanoTime() / 1_000_000L;
    }

    @Override public Runnable wrapTask(Runnable block) {
        return block;
    }

    @Override public void trackTask() {}

    @Override public void unTrackTask() {}

    @Override public void registerTimeLoopThread() {
        if (Thread.currentThread().getName().endsWith(TIMER_THREAD)) {
            timers = Thread.currentThread();
            while (!closed) LockSupport.park(this);
            return;
        }
        synchronized (this) {
            if (blocked++ == 0) blockedSince = real.getAsLong();
        }
    }

    @Override public void unregisterTimeLoopThread() {
        if (Thread.currentThread() == timers) return;
        synchronized (this) {
            blocked--;
        }
    }

    @Override public void parkNanos(Object blocker, long nanos) {
        if (nanos <= 0) return;
        LockSupport.parkNanos(blocker, closed ? nanos : Math.min(nanos, BLOCKED_POLL_NS));
        if (!closed) due.run();
    }

    @Override public void unpark(Thread thread) {
        LockSupport.unpark(thread);
    }

    public void close() {
        closed = true;
        LockSupport.unpark(timers);
    }
}
