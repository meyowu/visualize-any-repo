from tidy.adapters.store import save
from tidy.core.notes import Note


def register(sub):
    p = sub.add_parser("add")
    p.add_argument("text")
    p.set_defaults(run=run)


def run(args):
    save(Note.parse(args.text))
    return 0
