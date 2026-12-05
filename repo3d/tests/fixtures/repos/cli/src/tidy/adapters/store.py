import sqlite3
from pathlib import Path

from tidy.core.notes import Note

DB = Path.home() / ".tidy.sqlite"


def save(note: Note):
    with sqlite3.connect(DB) as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS notes (text TEXT, tags TEXT)")
        conn.execute("INSERT INTO notes VALUES (?, ?)", (note.text, ",".join(note.tags)))


def load_all():
    with sqlite3.connect(DB) as conn:
        return [Note(t, tags.split(",")) for t, tags in conn.execute("SELECT text, tags FROM notes")]
