// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "TidepoolNative",
    targets: [
        .target(name: "Bridge", dependencies: ["Haptics"]),
        .target(name: "Haptics", dependencies: ["HapticsCore"]),
        .target(name: "HapticsCore"),
        .testTarget(name: "HapticsTests", dependencies: ["Haptics"]),
    ]
)
