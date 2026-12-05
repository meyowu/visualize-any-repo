import 'package:flutter/material.dart';
import '../state/session.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final session = Session.start();
    return Text('High tide at ${session.nextHighTide()}');
  }
}
