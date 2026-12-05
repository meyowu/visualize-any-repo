import 'package:tide_engine/tide_engine.dart';

class Session {
  final String harbour;
  final Simulator sim;
  Session(this.harbour, this.sim);

  static Session start() => Session('Brest', Simulator());

  String nextHighTide() => sim.nextHighTide().toIso8601String();
}
