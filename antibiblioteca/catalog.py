"""Search Open Library and Google Books for explicitly identified editions."""

import os
import re
import unicodedata
from urllib.parse import urlencode

import httpx

from antibiblioteca.metadata import normalize_isbn


OPEN_LIBRARY_HEADERS = {"User-Agent": "MiAntibiblioteca/0.1 (personal local library)"}
OPEN_LIBRARY_LANGUAGES = {"es": "spa", "en": "eng"}
OPEN_LIBRARY_FIELDS = (
    "key,author_name,first_publish_year,editions,editions.key,editions.title,"
    "editions.language,editions.publisher,editions.cover_i,editions.isbn,editions.publish_year"
)


class CatalogUnavailable(Exception):
    def __init__(self, reason="unavailable"):
        self.reason = reason
        super().__init__(reason)


class InvalidIsbn(ValueError):
    """The query has the shape of an ISBN but its checksum is wrong."""


def normalized_text(value: str) -> str:
    return "".join(char for char in unicodedata.normalize("NFD", value.casefold())
                   if not unicodedata.combining(char))


async def search_open_library(query: str, language: str, publisher: str = "") -> list[dict]:
    """Return at most one edition per work in the requested language.

    Raises InvalidIsbn for ISBN-shaped queries with a bad checksum and
    CatalogUnavailable when Open Library cannot answer.
    """
    isbn = re.sub(r"[\s-]", "", query)
    is_isbn = re.fullmatch(r"(\d{13}|\d{9}[\dXx])", isbn)
    exact_isbn = normalize_isbn(isbn) if is_isbn else None
    if is_isbn and not exact_isbn:
        raise InvalidIsbn(query)
    term = f"isbn:{exact_isbn}" if exact_isbn else f"({query})"
    code = OPEN_LIBRARY_LANGUAGES[language]
    term += f" AND language:{code}"
    publisher = publisher.strip().replace("’", "'")
    if publisher:
        escaped = publisher.replace("\\", "\\\\").replace('"', '\\"')
        term += f' AND publisher:"{escaped}"'
    params = {"q": term, "limit": 12, "lang": language, "fields": OPEN_LIBRARY_FIELDS}
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.get(
                "https://openlibrary.org/search.json", params=params, headers=OPEN_LIBRARY_HEADERS,
            )
            response.raise_for_status()
            docs = response.json()["docs"]
            if not isinstance(docs, list):
                raise ValueError("Invalid search result list")
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
        raise CatalogUnavailable from error
    results = []
    seen_works = set()
    seen_editions = set()
    publisher_filter = normalized_text(publisher)
    for doc in docs:
        work_id = doc.get("key", "").split("/")[-1]
        if work_id in seen_works:
            continue
        for edition in doc.get("editions", {}).get("docs", []):
            source_id = edition.get("key", "").split("/")[-1]
            # Work titles/covers can belong to a different language; only trust
            # the matching edition's metadata and its explicitly declared language.
            if (
                code not in edition.get("language", [])
                or not re.fullmatch(r"OL\d+M", source_id)
                or source_id in seen_editions
            ):
                continue
            publishers = edition.get("publisher", [])
            if publisher_filter and not any(
                publisher_filter in normalized_text(name.replace("’", "'")) for name in publishers
            ):
                continue
            identifiers = [
                normalized for value in edition.get("isbn", [])
                if isinstance(value, str) and (normalized := normalize_isbn(value))
            ]
            if exact_isbn and exact_isbn not in identifiers:
                continue
            years = edition.get("publish_year", [])
            edition_year = years[0] if len(years) == 1 and re.fullmatch(r"[1-9]\d{3}", str(years[0])) else None
            seen_editions.add(source_id)
            if work_id:
                seen_works.add(work_id)
            results.append({
                "source_id": source_id,
                "work_id": work_id if re.fullmatch(r"OL\d+W", work_id) else None,
                "title": edition.get("title", "Sin título"),
                "author": ", ".join(doc.get("author_name", [])) or "Autor desconocido",
                "authors": doc.get("author_name", []),
                "year": doc.get("first_publish_year"),
                "publication_date": str(edition_year) if edition_year else None,
                "cover_id": edition.get("cover_i"),
                "publisher": ", ".join(publishers) or None,
                "language": code,
                "isbn": exact_isbn or next(iter(identifiers), None),
            })
            break
        if exact_isbn and results:
            break
    return results


async def search_google_books(query: str, language: str, publisher: str = "") -> list[dict]:
    isbn_query = normalize_isbn(query)
    term = f"isbn:{isbn_query}" if isbn_query else query
    if publisher.strip():
        escaped = publisher.strip().replace('"', '').replace('\\', '')
        term += f' inpublisher:"{escaped}"'
    params = {"q": term, "langRestrict": language, "printType": "books",
              "orderBy": "relevance", "maxResults": 40}
    api_key = os.environ.get("GOOGLE_BOOKS_API_KEY")
    if api_key:
        params["key"] = api_key
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get("https://www.googleapis.com/books/v1/volumes", params=params)
            response.raise_for_status()
            payload = response.json()
            items = payload.get("items", [])
            if not isinstance(items, list):
                raise ValueError("Invalid volume list")
    except httpx.HTTPStatusError as error:
        reason = "quota" if error.response.status_code == 429 else "credentials" if error.response.status_code in (401, 403) else "unavailable"
        raise CatalogUnavailable(reason) from error
    except (httpx.HTTPError, ValueError, AttributeError) as error:
        raise CatalogUnavailable from error
    results = []
    seen = set()
    for item in items:
        if not isinstance(item, dict):
            continue
        volume_id = item.get("id")
        info = item.get("volumeInfo")
        if not isinstance(volume_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", volume_id) or not isinstance(info, dict):
            continue
        title = info.get("title")
        if info.get("language") != language or not isinstance(title, str) or not title.strip():
            continue
        sale_info = item.get("saleInfo")
        if isinstance(sale_info, dict) and sale_info.get("isEbook") is True:
            continue
        edition_publisher = info.get("publisher")
        if not isinstance(edition_publisher, str):
            edition_publisher = None
        if publisher.strip() and normalized_text(publisher.strip()) not in normalized_text(edition_publisher or ""):
            continue
        identifiers = info.get("industryIdentifiers")
        isbn = next((value for identifier in identifiers if isinstance(identifier, dict)
                     and isinstance(identifier.get("identifier"), str)
                     and (value := normalize_isbn(identifier["identifier"]))), None) if isinstance(identifiers, list) else None
        if isbn_query and isbn != isbn_query:
            continue
        identity = isbn or volume_id
        if identity in seen:
            continue
        seen.add(identity)
        authors = info.get("authors")
        authors = [name[:1000] for name in authors if isinstance(name, str) and name.strip()][:100] if isinstance(authors, list) else []
        date = info.get("publishedDate")
        if not isinstance(date, str) or not re.fullmatch(r"\d{4}(?:-\d{2}){0,2}", date):
            date = None
        images = info.get("imageLinks")
        cover_url = None
        if isinstance(images, dict) and any(isinstance(images.get(key), str) and images[key] for key in ("thumbnail", "smallThumbnail")):
            # Generate a provider URL without copying tracking parameters or API keys.
            cover_url = "https://books.google.com/books/content?" + urlencode({"id": volume_id, "printsec": "frontcover", "img": "1", "zoom": "1"})
        pages = info.get("pageCount")
        results.append({
            "source_id": f"GB:{volume_id}", "title": title.strip()[:1000],
            "author": ", ".join(authors)[:1000] or "Autor desconocido", "authors": authors,
            "year": None, "publication_date": date,
            "publisher": edition_publisher[:1000] if edition_publisher else None,
            "language": {"es": "spa", "en": "eng"}[language],
            "isbn": isbn, "cover_id": None, "cover_url": cover_url,
            "number_of_pages": pages if type(pages) is int and 0 < pages <= 20000 else None,
        })
    return results[:12]
