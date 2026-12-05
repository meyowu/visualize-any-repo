import Flutter
import Haptics

public final class Bridge {
    public static func register(with messenger: FlutterBinaryMessenger) {
        let channel = FlutterMethodChannel(name: "tidepool/haptics", binaryMessenger: messenger)
        channel.setMethodCallHandler { call, result in
            if call.method == "pulse" { Haptics.shared.pulse() }
            result(nil)
        }
    }
}
