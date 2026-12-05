package dev.loom.examples

import dev.loom.core.PluginHost

fun main() {
    val host = PluginHost()
    host.startAll()
    println("loom started")
}
