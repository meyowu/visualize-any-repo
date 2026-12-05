import 'package:flutter_test/flutter_test.dart';
import 'package:tidepool_app/state/session.dart';

void main() {
  test('starts in Brest', () => expect(Session.start().harbour, 'Brest'));
}
