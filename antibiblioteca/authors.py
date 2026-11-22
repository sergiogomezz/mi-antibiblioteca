"""Display conventions are separate from catalogued identity."""

import re
import unicodedata

# Confirmed by the user and Herder's author credit. Keep a stable identity key
# matching previously shared author links.
FRANKL_NAMES = {
    "viktor emil frankl",
    "viktor frankl",
    "viktor e. frankl",
    "viktor e frankl",
}

_NAME_WORD = re.compile(r"[^\W\d_]+")
_NAME_PARTICLES = {"da", "das", "de", "del", "den", "der", "dos", "la", "las", "los", "van", "von"}
_NAME_SUFFIXES = {"II", "III", "IV", "VI", "VII", "VIII", "IX"}


def normal_name(name: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", name).casefold().split())


def normalize_author_display_name(name: str) -> str:
    name = unicodedata.normalize("NFC", name)

    def normalize_word(match: re.Match[str]) -> str:
        word = match.group()
        if len(word) == 1 or not word.isupper():
            return word
        if match.start() and name[match.start() - 1].isspace():
            if word in _NAME_SUFFIXES and not name[match.end():].strip(" ."):
                return word
            if word.lower() in _NAME_PARTICLES and not name[:match.start()].rstrip().endswith(","):
                return word.lower()
        return word.capitalize()

    return _NAME_WORD.sub(normalize_word, name)


def identity_key(name: str) -> str:
    key = normal_name(name)
    return "viktor emil frankl" if key in FRANKL_NAMES else key


def author_profile(name: str, preferences: dict) -> dict:
    key = identity_key(name)
    known = key == "viktor emil frankl"
    preference = preferences.get(key, {})
    return {
        "key": key,
        "catalog_name": name,
        "display_name": preference.get("display_name")
        or ("Viktor Frankl" if known else normalize_author_display_name(name)),
        "sort_name": preference.get("sort_name")
        or ("Frankl, Viktor" if known else None),
    }


def present_authors(record: dict, preferences: dict) -> dict:
    names = record.get("authors") or [record["author"]]
    return {
        **record,
        "author_profiles": [author_profile(name, preferences) for name in names],
    }
