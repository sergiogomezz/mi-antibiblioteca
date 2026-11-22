"""Search Google Books for explicitly identified editions."""

import os
import re
import unicodedata
from urllib.parse import urlencode

import httpx

from antibiblioteca.metadata import normalize_isbn


class CatalogUnavailable(Exception):
    def __init__(self, reason="unavailable"):
        self.reason = reason
        super().__init__(reason)


def normalized_text(value: str) -> str:
    return "".join(char for char in unicodedata.normalize("NFD", value.casefold())
                   if not unicodedata.combining(char))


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
