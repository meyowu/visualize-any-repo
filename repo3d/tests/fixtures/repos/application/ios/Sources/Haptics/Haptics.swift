import Foundation
import HapticsCore

public final class Haptics {
    public static let shared = Haptics()
    private let engine = HapticsEngine()

    public func pulse() { engine.play(0.6) }
}
