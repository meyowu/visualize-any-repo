import 'package:flutter/material.dart';
import '../state/session.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) => Text(Session.start().harbour);
}
