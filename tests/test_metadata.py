import asyncio

import httpx
import pytest

from antibiblioteca.metadata import google_books_metadata, normalize_isbn, open_library_metadata


@pytest.mark.parametrize('raw, expected', [
    ('0-14-118280-6', '9780141182803'),
    ('978-0-14-118280-3', '9780141182803'),
    ('080442957X', '9780804429573'),
    ('9780141182804', None), ('0141182805', None), ('', None),
])
def test_isbn_checksums_and_canonical_format(raw, expected):
    assert normalize_isbn(raw) == expected


def test_google_checks_isbn_language_format_and_conflicting_page_counts(monkeypatch):
    def volume(isbn='9780141182803', language='en', pages=300, ebook=False):
        return {'id': 'volume_1', 'volumeInfo': {
            'title': 'Ulysses', 'language': language, 'pageCount': pages,
            'industryIdentifiers': [{'type': 'ISBN_13', 'identifier': isbn}],
        }, 'saleInfo': {'isEbook': ebook}}

    items = [volume(isbn='9788425451096'), volume(language='es'),
             volume(ebook=True), volume(pages=True), volume(pages=500)]

    async def get(self, url, **kwargs):
        assert url == 'https://www.googleapis.com/books/v1/volumes'
        assert kwargs['params']['q'] == 'isbn:9780141182803'
        return httpx.Response(200, json={'items': items}, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx.AsyncClient, 'get', get)
    metadata = asyncio.run(google_books_metadata('0141182806', 'eng'))
    assert metadata['number_of_pages'] == 500
    assert metadata['language'] == 'eng'
    items[:] = [volume(pages=300), volume(pages=500)]
    assert asyncio.run(google_books_metadata('0141182806', 'eng'))['number_of_pages'] is None
    items[:] = [volume(language='de'), volume(isbn='9788425451096')]
    assert asyncio.run(google_books_metadata('0141182806', 'eng')) is None


def test_google_key_is_used_server_side_and_provider_errors_are_contained(monkeypatch):
    from antibiblioteca.metadata import MetadataUnavailable

    monkeypatch.setenv('GOOGLE_BOOKS_API_KEY', 'test-key')

    async def get(self, url, **kwargs):
        assert kwargs['params']['key'] == 'test-key'
        return httpx.Response(429, json={'error': {'code': 429}}, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx.AsyncClient, 'get', get)
    with pytest.raises(MetadataUnavailable):
        asyncio.run(google_books_metadata('9780141182803', 'eng'))


@pytest.mark.parametrize(
    "value, expected",
    [(176, 176), (None, None), (0, None), (-1, None), ("176", None), (True, None), (20001, None)],
)
def test_open_library_edition_pages_are_validated(monkeypatch, value, expected):
    async def get(self, url, **kwargs):
        assert url == "https://openlibrary.org/books/OL123M.json"
        return httpx.Response(200, json={"number_of_pages": value}, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    assert asyncio.run(open_library_metadata("OL123M"))["number_of_pages"] == expected


def test_open_library_metadata_takes_a_valid_edition_isbn_and_contains_errors(monkeypatch):
    payload = {"isbn_13": ["9780141182804"], "isbn_10": ["0141182806"]}

    async def get(self, url, **kwargs):
        if payload is None:
            raise httpx.ConnectError("offline")
        return httpx.Response(200, json=payload, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    assert asyncio.run(open_library_metadata("OL123M"))["isbn"] == "9780141182803"
    # Works and Google Books identifiers have no Open Library edition record.
    assert asyncio.run(open_library_metadata("OL1W")) == {}
    assert asyncio.run(open_library_metadata("GB:abc")) == {}
    payload = None
    assert asyncio.run(open_library_metadata("OL123M")) == {}
