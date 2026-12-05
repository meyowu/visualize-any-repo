from ..adapters.remote import push
from ..adapters.store import load_all


def register(sub):
    sub.add_parser("sync").set_defaults(run=run)


def run(args):
    push(load_all())
    return 0
