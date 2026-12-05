import 'package:flutter/services.dart';
import 'harmonics.dart';

class Simulator {
  static const channel = MethodChannel('tidepool/haptics');

  DateTime nextHighTide() {
    final t = Harmonics.m2Period();
    channel.invokeMethod('pulse');
    return DateTime.now().add(t);
  }
}
