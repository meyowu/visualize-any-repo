package dev.loom.metrics

import dev.loom.core.Plugin
import dev.loom.core.PluginHost

class MetricsPlugin : Plugin {
    override fun name() = "metrics"

    override fun start(host: PluginHost) {
        host.scheduler().every(10_000) { Counters.flush() }
    }
}
