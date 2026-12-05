from dataclasses import dataclass, field

from .tags import extract_tags


@dataclass
class Note:
    text: str
    tags: list = field(default_factory=list)

    @classmethod
    def parse(cls, text):
        return cls(text=text, tags=extract_tags(text))
