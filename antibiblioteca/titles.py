import re


_WORD = re.compile(r"[^\W\d_]+")
_ACRONYMS = frozenset(
    {"ADN", "API", "ARN", "BBC", "CIA", "DNA", "FBI", "ISBN", "NASA", "NATO",
     "ONU", "OTAN", "PDF", "RNA", "UE", "UK", "UN", "UNESCO", "USA", "USB"}
)
_ROMAN_NUMERAL = re.compile(r"(?=.{2,}$)X{0,3}(?:IX|IV|V?I{0,3})")


def normalize_title(title: str, language: str | None) -> str:
    title = title.strip()
    first_word = _WORD.search(title)
    if first_word is None:
        return title

    if title.isupper():
        acronyms = _ACRONYMS
        if language == "spa":
            acronyms |= {"IA"}
        elif language == "eng":
            acronyms |= {"AI", "I"}

        def restore_word(match: re.Match[str]) -> str:
            word = match.group()
            if word in acronyms or _ROMAN_NUMERAL.fullmatch(word):
                return word
            if match.start() == first_word.start():
                return word.capitalize()
            return word.lower()

        return _WORD.sub(restore_word, title)

    word = first_word.group()
    if not word.islower():
        # Existing mixed case can carry a proper name or intentional spelling.
        return title
    return title[:first_word.start()] + word.capitalize() + title[first_word.end():]
