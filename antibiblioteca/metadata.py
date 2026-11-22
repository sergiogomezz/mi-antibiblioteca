"""Resolve edition identifiers and fetch matching Google Books metadata."""

import os
import re
from urllib.parse import urlsplit, urlunsplit

import httpx


class MetadataUnavailable(Exception):
    """A metadata provider could not complete the lookup."""


def normalize_isbn(value: str) -> str | None:
    """Validate an ISBN checksum and return its canonical ISBN-13."""
    value = re.sub(r"[\s-]", "", value).upper()
    if re.fullmatch(r"\d{9}[\dX]", value):
        digits = [int(char) if char != "X" else 10 for char in value]
        if sum((10 - index) * digit for index, digit in enumerate(digits)) % 11:
            return None
        value = "978" + value[:9]
        checksum = (-sum(int(char) * (1 if index % 2 == 0 else 3)
                         for index, char in enumerate(value))) % 10
        return value + str(checksum)
    if re.fullmatch(r"97[89]\d{10}", value):
        if sum(int(char) * (1 if index % 2 == 0 else 3)
               for index, char in enumerate(value)) % 10 == 0:
            return value
    return None


def normalize_amazon_url(value: str | None) -> str | None:
    """Accept Amazon product links and remove tracking parameters."""
    if value is None or not value.strip():
        return None
    parsed = urlsplit(value.strip())
    host = (parsed.hostname or "").lower()
    domains = {"amazon.es", "amazon.com", "amazon.co.uk", "amazon.de", "amazon.fr",
               "amazon.it", "amazon.ca", "amazon.com.mx"}
    product = re.search(r"/(?:dp|gp/product)/([A-Z0-9]{10})(?:/|$)", parsed.path, re.I)
    if (parsed.scheme != "https" or host.removeprefix("www.") not in domains
            or parsed.username or parsed.password or parsed.port not in (None, 443)
            or not product):
        raise ValueError("Use an HTTPS Amazon product link containing /dp/ or /gp/product/.")
    return urlunsplit(("https", host, f"/dp/{product[1].upper()}", "", ""))


async def open_library_metadata(source_id: str) -> dict:
    if not re.fullmatch(r"OL\d+M", source_id):
        return {}
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.get(
                f"https://openlibrary.org/books/{source_id}.json",
                headers={"User-Agent": "MiAntibiblioteca/0.1 (personal local library)"},
            )
            response.raise_for_status()
            data = response.json()
            identifiers = data.get("isbn_13", []) + data.get("isbn_10", [])
            isbn = next((normalized for value in identifiers if isinstance(value, str)
                         and (normalized := normalize_isbn(value))), None)
            pages = data.get("number_of_pages")
            return {"isbn": isbn, "number_of_pages": pages if type(pages) is int and 0 < pages <= 20000 else None}
    except (httpx.HTTPError, ValueError, AttributeError, TypeError):
        return {}


async def google_books_metadata(isbn: str, language: str | None) -> dict | None:
    isbn = normalize_isbn(isbn)
    if not isbn:
        return None
    params = {"q": f"isbn:{isbn}", "maxResults": 10, "printType": "books"}
    api_key = os.environ.get("GOOGLE_BOOKS_API_KEY")
    if api_key:
        params["key"] = api_key
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get("https://www.googleapis.com/books/v1/volumes", params=params)
            response.raise_for_status()
            items = response.json().get("items", [])
    except (httpx.HTTPError, ValueError, AttributeError) as error:
        raise MetadataUnavailable from error
    expected_language = {"spa": "es", "eng": "en"}.get(language)
    matches = []
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict) or not isinstance(item.get("volumeInfo"), dict):
            continue
        info = item["volumeInfo"]
        identifiers = info.get("industryIdentifiers", [])
        if not isinstance(identifiers, list):
            continue
        same_isbn = any(isinstance(identifier, dict) and
                        isinstance(identifier.get("identifier"), str) and
                        normalize_isbn(identifier["identifier"]) == isbn
                        for identifier in identifiers)
        item_language = info.get("language")
        if not same_isbn or item_language not in ("es", "en") or (expected_language and item_language != expected_language):
            continue
        # Google may expose an ebook with the print ISBN as well. Its pagination
        # must not determine the physical spine's thickness.
        sale_info = item.get("saleInfo")
        if isinstance(sale_info, dict) and sale_info.get("isEbook") is True:
            continue
        pages = info.get("pageCount")
        volume_id = item.get("id", "")
        if not isinstance(volume_id, str):
            volume_id = ""
        matches.append({
            "isbn": isbn,
            "title": info.get("title") if isinstance(info.get("title"), str) else None,
            "publisher": info.get("publisher") if isinstance(info.get("publisher"), str) else None,
            "publication_date": info.get("publishedDate") if isinstance(info.get("publishedDate"), str) else None,
            "language": {"es": "spa", "en": "eng"}[item_language],
            "number_of_pages": pages if type(pages) is int and 0 < pages <= 20000 else None,
            "source": "google_books",
            "source_url": f"https://books.google.com/books?id={volume_id}" if re.fullmatch(r"[\w-]+", volume_id) else None,
        })
    page_counts = {match["number_of_pages"] for match in matches if match["number_of_pages"]}
    if len(page_counts) > 1:
        # Conflicting records are not a trustworthy physical page count.
        for match in matches:
            match["number_of_pages"] = None
    return next((match for match in matches if match["number_of_pages"]), matches[0] if matches else None)
