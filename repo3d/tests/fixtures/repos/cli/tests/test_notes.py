from tidy.core.notes import Note


def test_tags():
    assert Note.parse("buy #milk").tags == ["milk"]
