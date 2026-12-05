import argparse

from tidy.commands import add, sync


def main(argv=None):
    parser = argparse.ArgumentParser(prog="tidy")
    sub = parser.add_subparsers(dest="command", required=True)
    add.register(sub)
    sync.register(sub)
    args = parser.parse_args(argv)
    return args.run(args)
