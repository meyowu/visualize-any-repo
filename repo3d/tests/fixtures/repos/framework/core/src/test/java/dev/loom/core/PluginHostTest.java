package dev.loom.core;

import org.junit.jupiter.api.Test;

class PluginHostTest {
    @Test
    void startsWithoutPlugins() { new PluginHost().startAll(); }
}
