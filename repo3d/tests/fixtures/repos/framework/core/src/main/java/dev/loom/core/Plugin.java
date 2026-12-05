package dev.loom.core;

public interface Plugin {
    String name();
    void start(PluginHost host);
}
