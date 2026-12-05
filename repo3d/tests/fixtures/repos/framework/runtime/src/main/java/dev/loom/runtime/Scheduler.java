package dev.loom.runtime;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;

public final class Scheduler {
    private final ScheduledExecutorService pool = Executors.newScheduledThreadPool(2);

    public void every(long millis, Runnable task) {
        pool.scheduleAtFixedRate(task, 0, millis, java.util.concurrent.TimeUnit.MILLISECONDS);
    }
}
