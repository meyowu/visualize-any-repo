#!/usr/bin/env python3
"""Run the repo3d CLI bundled with this skill: python3 scripts/repo3d.py <command> [options]."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from repo3d.cli import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
