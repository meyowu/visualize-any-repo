package dev.loom.core;

import dev.loom.runtime.Scheduler;
import java.util.ServiceLoader;

public final class PluginHost {
    private final Scheduler scheduler = new Scheduler();

    public void startAll() {
        for (Plugin plugin : ServiceLoader.load(Plugin.class)) {
            plugin.start(this);
        }
    }

    public Scheduler scheduler() { return scheduler; }
}
