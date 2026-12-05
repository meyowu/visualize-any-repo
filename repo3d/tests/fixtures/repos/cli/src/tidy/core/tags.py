import re


def extract_tags(text):
    return sorted(set(re.findall(r"#(\w+)", text)))
