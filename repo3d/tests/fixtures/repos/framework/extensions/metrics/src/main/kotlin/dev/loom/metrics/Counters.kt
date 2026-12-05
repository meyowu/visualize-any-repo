package dev.loom.metrics

object Counters {
    private val values = mutableMapOf<String, Long>()

    fun flush() = values.clear()
}
