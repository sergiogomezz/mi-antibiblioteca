import httpx
import pytest
from fastapi.testclient import TestClient
from antibiblioteca import app as module


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(module, "DB_PATH", tmp_path / "library.sqlite3")

    async def no_pages(source_id):
        return {}

    async def no_image(url):
        return None

    monkeypatch.setattr(module, "open_library_metadata", no_pages)
    monkeypatch.setattr(module, "download_portrait", no_image)
    with TestClient(module.app) as client:
        yield client


BOOK = {
    "source_id": "OL123M",
    "title": "Un libro",
    "author": "Una autora",
    "cover_id": 123,
}


def test_library_survives_reopening_and_rejects_duplicates(client):
    created = client.post("/api/books", json=BOOK)
    assert created.status_code == 201
    book = created.json()
    assert book["status"] == "pending"
    assert book["number_of_pages"] is None
    assert client.post("/api/books", json=BOOK).status_code == 409
    assert (
        client.patch(f"/api/books/{book['id']}", json={"status": "read"}).json()[
            "status"
        ]
        == "read"
    )
    with TestClient(module.app) as reopened:
        assert reopened.get("/api/books").json()[0]["status"] == "read"
    assert client.delete(f"/api/books/{book['id']}").status_code == 204
    assert client.get("/api/books").json() == []


def test_validation_and_foreign_origin(client):
    assert (
        client.post("/api/books", json={**BOOK, "source_id": "../evil"}).status_code
        == 422
    )
    assert (
        client.post(
            "/api/books", json=BOOK, headers={"Origin": "https://foreign.example"}
        ).status_code
        == 403
    )
    assert client.patch("/api/books/999", json={"status": "invalid"}).status_code == 422
    assert client.patch("/api/books/999", json={"status": "read"}).status_code == 404


def test_search_maps_metadata_and_isbn(client, monkeypatch):
    async def get(self, url, **kwargs):
        assert kwargs["params"]["q"] in (
            "isbn:9780141182803 AND language:eng",
            "(Ulysses) AND language:eng",
        )
        return httpx.Response(
            200,
            json={
                "docs": [
                    {
                        "key": "/works/OL1W",
                        "title": "Unrelated German work title",
                        "author_name": ["Albert Camus"],
                        "cover_i": 999,
                        "editions": {
                            "docs": [
                                {
                                    "key": "/books/OL9M",
                                    "title": "Another English edition",
                                    "language": ["eng"],
                                    "isbn": ["9788425423314"],
                                },
                                {
                                    "key": "/books/OL2M",
                                    "title": "Ulysses",
                                    "language": ["eng"],
                                    "publisher": ["Penguin"],
                                    "cover_i": 45,
                                    "isbn": ["0141182806"],
                                    "publish_year": [2000],
                                },
                                {
                                    "key": "/books/OL3M",
                                    "title": "German edition",
                                    "language": ["ger"],
                                },
                                {"key": "/books/OL4M", "title": "Unknown language"},
                            ]
                        },
                    }
                ]
            },
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    result = client.get(
        "/api/search", params={"q": "978-0-14-118280-3", "language": "en", "provider": "open_library"}
    )
    assert result.status_code == 200
    assert result.json()[0]["source_id"] == "OL2M"
    assert result.json()[0]["author"] == "Albert Camus"
    assert len(result.json()) == 1
    assert result.json()[0]["cover_id"] == 45
    assert result.json()[0]["title"] == "Ulysses"
    assert result.json()[0]["publisher"] == "Penguin"
    assert result.json()[0]["language"] == "eng"
    assert result.json()[0]["isbn"] == "9780141182803"
    assert result.json()[0]["publication_date"] == "2000"
    assert result.json()[0]["work_id"] == "OL1W"

    title_results = client.get("/api/search", params={"q": "Ulysses", "language": "en"}).json()
    assert [book["source_id"] for book in title_results] == ["OL9M"]


def test_search_failure_is_actionable(client, monkeypatch):
    async def get(self, url, **kwargs):
        raise httpx.ConnectError("offline")

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    assert client.get("/api/search", params={"q": "Camus"}).status_code == 502


def test_spanish_default_and_publisher_filter(client, monkeypatch):
    async def get(self, url, **kwargs):
        assert kwargs["params"]["q"].endswith('AND language:spa AND publisher:"Herder"')
        return httpx.Response(200, json={"docs": []}, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    assert (
        client.get("/api/search", params={"q": "Frankl", "publisher": "Herder"}).json()
        == []
    )
    assert (
        client.get("/api/search", params={"q": "Frankl", "language": "de"}).status_code
        == 422
    )


def test_existing_database_migrates_without_losing_books(tmp_path, monkeypatch):
    import sqlite3

    path = tmp_path / "old.sqlite3"
    with sqlite3.connect(path) as db:
        db.execute(
            "CREATE TABLE books (id INTEGER PRIMARY KEY, source_id TEXT UNIQUE, title TEXT, author TEXT, year INTEGER, cover_id INTEGER, status TEXT, created_at TEXT)"
        )
        db.execute(
            "INSERT INTO books VALUES (1,'OL1M','Mi libro','Autor',2000,NULL,'read','2026-01-01')"
        )
    monkeypatch.setattr(module, "DB_PATH", path)

    async def no_pages(source_id):
        return {}

    monkeypatch.setattr(module, "open_library_metadata", no_pages)
    with TestClient(module.app) as migrated:
        book = migrated.get("/api/books").json()[0]
        assert book["title"] == "Mi libro" and book["status"] == "read"
        assert book["ownership"] == "owned"
        assert book["publisher"] is None
        assert (
            migrated.post(
                "/api/books",
                json={
                    **BOOK,
                    "publisher": "Herder",
                    "language": "spa",
                    "number_of_pages": 200,
                },
            ).json()["publisher"]
            == "Herder"
        )


def test_pages_are_fetched_saved_and_can_be_corrected(client, monkeypatch):
    async def pages(source_id):
        assert source_id == BOOK["source_id"]
        return {"number_of_pages": 176}

    monkeypatch.setattr(module, "open_library_metadata", pages)
    created = client.post("/api/books", json=BOOK).json()
    assert created["number_of_pages"] == 176
    path = f"/api/books/{created['id']}"
    assert (
        client.patch(path, json={"number_of_pages": 240}).json()["number_of_pages"]
        == 240
    )
    assert client.patch(path, json={"status": "read"}).json()["number_of_pages"] == 240
    assert client.patch(path, json={"number_of_pages": 0}).status_code == 422
    assert client.patch(path, json={"status": None}).status_code == 422
    assert (
        client.patch(path, json={"number_of_pages": None}).json()["number_of_pages"]
        is None
    )


def test_spine_choice_survives_reload_and_can_return_to_automatic(client):
    created = client.post("/api/books", json={**BOOK, "number_of_pages": 200}).json()
    path = f"/api/books/{created['id']}"
    assert created["spine_style"] is None
    assert (
        client.patch(path, json={"spine_style": "anagrama-compactos"}).json()[
            "spine_style"
        ]
        == "anagrama-compactos"
    )
    assert client.get("/api/books").json()[0]["spine_style"] == "anagrama-compactos"
    assert client.patch(path, json={"spine_style": "unknown"}).status_code == 422
    assert client.patch(path, json={"spine_style": None}).json()["spine_style"] is None
    assert client.get("/api/books").json()[0]["number_of_pages"] == 200


def test_coauthors_are_preserved_in_all_book_responses(client):
    created = client.post(
        "/api/books",
        json={**BOOK, "number_of_pages": 100, "authors": ["Autora Uno", "Autor Dos"]},
    ).json()
    assert created["authors"] == ["Autora Uno", "Autor Dos"]
    assert "authors_json" not in created
    assert client.get("/api/books").json()[0]["authors"] == created["authors"]
    updated = client.patch(
        f"/api/books/{created['id']}", json={"status": "read"}
    ).json()
    assert updated["authors"] == created["authors"]


def test_portrait_is_linked_to_book_and_cached(client, monkeypatch):
    calls = []

    async def resolve(source_id, name):
        calls.append(source_id)
        return {
            "author_id": "OL1A",
            "photo_url": "https://covers.openlibrary.org/a/id/1-M.jpg",
            "source_url": "https://openlibrary.org/authors/OL1A",
        }

    monkeypatch.setattr(module, "resolve_portrait", resolve)
    book = client.post("/api/books", json={**BOOK, "number_of_pages": 100}).json()
    params = {"book_id": book["id"], "name": BOOK["author"]}
    assert (
        client.get("/api/authors/portrait", params=params).json()["author_id"] == "OL1A"
    )
    assert client.get("/api/authors/portrait", params=params).status_code == 200
    assert calls == [BOOK["source_id"]]
    assert (
        client.get(
            "/api/authors/portrait", params={**params, "name": "Someone else"}
        ).status_code
        == 404
    )


def test_saved_portrait_is_shared_by_author_and_served_from_sqlite(client, monkeypatch):
    metadata = {
        "photo_url": "https://upload.wikimedia.org/portrait.png",
        "source_url": "https://commons.wikimedia.org/wiki/File:Portrait.png",
        "credit": "Test Photographer",
    }
    downloads = []

    async def resolve(source_id, name):
        return metadata

    async def download(url):
        downloads.append(url)
        return b"portrait bytes", "image/png"

    monkeypatch.setattr(module, "resolve_portrait", resolve)
    monkeypatch.setattr(module, "download_portrait", download)
    first = client.post("/api/books", json=BOOK).json()
    second = client.post("/api/books", json={**BOOK, "source_id": "OL234M"}).json()
    params = {"book_id": first["id"], "name": BOOK["author"]}
    portrait = client.get("/api/authors/portrait", params=params).json()
    assert portrait["photo_url"].startswith("/api/authors/portrait-image/")
    assert portrait["credit"] == metadata["credit"]
    assert portrait["source_url"] == metadata["source_url"]
    assert client.get("/api/authors/portrait", params={**params, "book_id": second["id"]}).json() == portrait
    assert all(book["author_profiles"][0]["portrait"] == portrait for book in client.get("/api/books").json())
    image = client.get(portrait["photo_url"])
    assert image.content == b"portrait bytes"
    assert image.headers["content-type"] == "image/png"
    assert "immutable" in image.headers["cache-control"]
    assert downloads == [metadata["photo_url"]]


@pytest.mark.parametrize(
    "name, photos, found",
    [
        ("Una autora", [123], True),
        ("Otra persona", [123], False),
        ("Una autora", [-1], False),
    ],
)
def test_portrait_uses_book_references_and_valid_photos(
    monkeypatch, name, photos, found
):
    import asyncio
    from antibiblioteca import portraits

    async def no_wait(delay):
        pass

    monkeypatch.setattr(portraits.asyncio, "sleep", no_wait)

    async def get(self, url, **kwargs):
        data = {
            "https://openlibrary.org/books/OL1M.json": {
                "works": [{"key": "/works/OL2W"}]
            },
            "https://openlibrary.org/works/OL2W.json": {
                "authors": [{"author": {"key": "/authors/OL3A"}}]
            },
            "https://openlibrary.org/authors/OL3A.json": {
                "name": "Una autora",
                "photos": photos,
            },
        }[url]
        return httpx.Response(200, json=data, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    result = asyncio.run(portraits.resolve_portrait("OL1M", name))
    assert bool(result) == found
    if found:
        assert (
            result["photo_url"]
            == "https://covers.openlibrary.org/a/id/123-M.jpg?default=false"
        )


def test_preferred_author_name_keeps_catalog_and_portraits_intact(client, monkeypatch):
    created = client.post(
        "/api/books",
        json={
            **BOOK,
            "author": "Viktor Emil Frankl",
            "authors": ["Viktor Emil Frankl"],
            "number_of_pages": 157,
        },
    ).json()
    profile = created["author_profiles"][0]
    assert profile["display_name"] == "Viktor Frankl"
    assert profile["sort_name"] == "Frankl, Viktor"
    assert created["author"] == "Viktor Emil Frankl"
    edited = client.put(
        "/api/authors/preference",
        json={
            "book_id": created["id"],
            "catalog_name": "Viktor Emil Frankl",
            "display_name": "Viktor E. Frankl",
            "sort_name": "Frankl, Viktor E.",
        },
    )
    assert edited.status_code == 200
    assert edited.json()[0]["author_profiles"][0]["display_name"] == "Viktor E. Frankl"
    assert (
        client.get("/api/books").json()[0]["author_profiles"][0]["sort_name"]
        == "Frankl, Viktor E."
    )
    assert (
        client.put(
            "/api/authors/preference",
            json={
                "book_id": created["id"],
                "catalog_name": "Otra persona",
                "display_name": "X",
                "sort_name": "X",
            },
        ).status_code
        == 404
    )
    assert (
        client.put(
            "/api/authors/preference",
            json={
                "book_id": created["id"],
                "catalog_name": "Viktor Emil Frankl",
                "display_name": "  ",
                "sort_name": "X",
            },
        ).status_code
        == 422
    )


def test_author_display_normalizes_uppercase_catalog_words(client):
    names = ["Santiago BILIKIS", "J. L. DE LA CRUZ", "Anne-Marie McDonald"]
    created = client.post("/api/books", json={**BOOK, "author": names[0], "authors": names})
    assert created.status_code == 201
    book = client.get("/api/books").json()[0]
    assert book["authors"] == names
    assert [
        (profile["catalog_name"], profile["display_name"])
        for profile in book["author_profiles"]
    ] == list(zip(names, ["Santiago Bilikis", "J. L. de la Cruz", "Anne-Marie McDonald"]))


def test_title_can_be_corrected_and_persists_without_changing_edition(client):
    book = client.post("/api/books", json={**BOOK, "title": "Ensayo Sobre la Ceguera / Blindness"}).json()
    path = f"/api/books/{book['id']}"
    response = client.patch(path, json={"title": "  Ensayo sobre la ceguera  "})
    assert response.status_code == 200
    saved = response.json()
    assert saved == {**book, "title": "Ensayo sobre la ceguera"}
    for invalid in [None, "", "  ", "x" * 1001]:
        assert client.patch(path, json={"title": invalid}).status_code == 422
    client.patch(path, json={"status": "read"})
    with TestClient(module.app) as reopened:
        assert reopened.get("/api/books").json()[0]["title"] == saved["title"]
    assert client.patch("/api/books/999", json={"title": "Otro"}).status_code == 404


@pytest.mark.parametrize(("title", "language", "expected"), [
    ("  ¿QUÉ ES LA IA?  ", "spa", "¿Qué es la IA?"),
    ("HOW I LEARNED ABOUT NASA", "eng", "How I learned about NASA"),
    ("la historia de España en el siglo XXI", "spa", "La historia de España en el siglo XXI"),
    ("iPhone y otras historias", "spa", "iPhone y otras historias"),
])
def test_title_capitalization_is_normalized_when_saved(client, title, language, expected):
    created = client.post("/api/books", json={**BOOK, "title": title, "language": language})
    assert created.status_code == 201
    assert created.json()["title"] == expected

    edited = client.patch(f"/api/books/{created.json()['id']}", json={"title": title})
    assert edited.status_code == 200
    assert edited.json()["title"] == expected
    assert client.get("/api/books").json()[0]["title"] == expected


def test_detail_saves_fields_together_and_rejects_invalid_changes_atomically(client):
    book = client.post("/api/books", json=BOOK).json()
    path = f"/api/books/{book['id']}"
    changes = {"title": "Título corregido", "number_of_pages": 250,
               "status": "read", "spine_style": "anagrama"}
    assert client.patch(path, json={**changes, "number_of_pages": 0}).status_code == 422
    assert client.get("/api/books").json()[0] == book
    saved = client.patch(path, json=changes).json()
    assert saved == {**book, **changes}
    with TestClient(module.app) as reopened:
        assert reopened.get("/api/books").json()[0] == saved


def test_links_and_identifiers_are_validated_and_saved_together(client):
    book = client.post('/api/books', json=BOOK).json()
    path = f"/api/books/{book['id']}"
    saved = client.patch(path, json={
        'isbn': '0-14-118280-6',
        'amazon_url': 'https://www.amazon.es/a-title/dp/0141182806/ref=abc?tag=tracking',
    })
    assert saved.status_code == 200
    assert saved.json()['isbn'] == '9780141182803'
    assert saved.json()['amazon_url'] == 'https://www.amazon.es/dp/0141182806'
    for url in ['javascript:alert(1)', 'https://amazon.es.evil.test/dp/0141182806',
                'https://evil.test/dp/0141182806', 'http://amazon.es/dp/0141182806',
                'https://www.amazon.es/s?k=book', 'https://user@amazon.es/dp/0141182806']:
        assert client.patch(path, json={'amazon_url': url}).status_code == 422
    assert client.patch(path, json={'isbn': '9780141182804'}).status_code == 422
    assert client.patch(path, json={'isbn': None, 'amazon_url': None}).json()['isbn'] is None
    assert client.get('/api/books').json()[0]['amazon_url'] is None


def test_editing_isbn_rejects_an_edition_already_saved_in_another_book(client):
    first = client.post('/api/books', json={**BOOK, 'isbn': '9780141182803'}).json()
    second = client.post('/api/books', json={**BOOK, 'source_id': 'OL456M', 'ownership': 'wishlist'}).json()
    duplicate = client.patch(f"/api/books/{second['id']}", json={'isbn': '0-14-118280-6', 'title': 'Otro título'})
    assert duplicate.status_code == 409
    assert duplicate.json()['detail'] == 'Esta edición ya está guardada en tu biblioteca o en deseos.'
    # The whole change is rejected, not only the ISBN.
    saved = {book['id']: book for book in client.get('/api/books').json()}
    assert saved[second['id']]['isbn'] is None and saved[second['id']]['title'] == 'Un libro'
    # Saving a book's own ISBN again is not a duplicate.
    assert client.patch(f"/api/books/{first['id']}", json={'isbn': '9780141182803'}).status_code == 200
    assert client.patch('/api/books/999', json={'isbn': '9780141182803'}).status_code == 404


def test_google_metadata_preview_does_not_write_or_replace_manual_data(client, monkeypatch):
    async def edition(source_id):
        return {'isbn': '9780141182803', 'number_of_pages': 300}

    async def google(isbn, language):
        assert isbn == '9780141182803'
        assert language == 'eng'
        return {'isbn': isbn, 'number_of_pages': 400, 'source': 'google_books'}

    monkeypatch.setattr(module, 'open_library_metadata', edition)
    monkeypatch.setattr(module, 'google_books_metadata', google)
    book = client.post('/api/books', json={**BOOK, 'number_of_pages': 222, 'language': 'eng'}).json()
    assert book['number_of_pages'] == 222
    path = f"/api/books/{book['id']}"
    preview = client.get(path + '/metadata', params={'provider': 'google_books'}).json()
    assert preview['number_of_pages'] == 400
    assert client.get('/api/books').json()[0] == book
    client.patch(path, json={'title': 'My corrected title'})
    assert client.get('/api/books').json()[0]['number_of_pages'] == 222
    assert client.get(path + '/metadata', params={'isbn': 'invalid'}).status_code == 422
    assert client.get('/api/books/999/metadata').status_code == 404


def test_google_fills_missing_pages_on_add_and_outages_keep_open_library_data(client, monkeypatch):
    from antibiblioteca.metadata import MetadataUnavailable

    async def edition(source_id):
        return {'isbn': '9780141182803', 'number_of_pages': 300}

    async def google(isbn, language):
        return {'number_of_pages': 400}

    monkeypatch.setattr(module, 'open_library_metadata', edition)
    monkeypatch.setattr(module, 'google_books_metadata', google)
    first = client.post('/api/books', json={**BOOK, 'source_id': 'GB:example'}).json()
    assert first['number_of_pages'] == 400
    client.delete(f"/api/books/{first['id']}")

    async def unavailable(isbn, language):
        raise MetadataUnavailable

    monkeypatch.setattr(module, 'google_books_metadata', unavailable)
    second = client.post('/api/books', json={**BOOK, 'source_id': 'OL456M'}).json()
    assert second['number_of_pages'] == 300
    assert second['isbn'] == '9780141182803'
    preview = client.get(f"/api/books/{second['id']}/metadata", params={'provider': 'google_books'}).json()
    assert preview['number_of_pages'] == 300
    assert preview['source'] == 'open_library'
    assert preview['notice']


def test_changed_isbn_never_inherits_pages_from_a_different_edition(client, monkeypatch):
    async def edition(source_id):
        return {'isbn': '9788425451096', 'number_of_pages': 300}

    async def google(isbn, language):
        return None

    monkeypatch.setattr(module, 'open_library_metadata', edition)
    monkeypatch.setattr(module, 'google_books_metadata', google)
    book = client.post('/api/books', json={**BOOK, 'isbn': '9780141182803'}).json()
    assert book['number_of_pages'] is None
    preview = client.get(f"/api/books/{book['id']}/metadata", params={'provider': 'google_books'}).json()
    assert preview['number_of_pages'] is None
    assert preview['source'] is None


def test_wishlist_persists_and_can_be_acquired_without_losing_metadata(client):
    created = client.post('/api/books', json={
        **BOOK, 'ownership': 'wishlist', 'number_of_pages': 240,
        'isbn': '9780141182803', 'amazon_url': 'https://www.amazon.es/dp/0141182806',
        'authors': ['Una autora', 'Another Author'],
    })
    assert created.status_code == 201
    wished = created.json()
    assert wished['ownership'] == 'wishlist'
    assert wished['status'] == 'pending'
    with TestClient(module.app) as reopened:
        assert reopened.get('/api/books').json()[0] == wished
    assert client.post('/api/books', json={**BOOK, 'ownership': 'owned'}).status_code == 409
    path = f"/api/books/{wished['id']}"
    acquired = client.patch(path, json={'ownership': 'owned'}).json()
    assert acquired == {**wished, 'ownership': 'owned'}
    assert len(client.get('/api/books').json()) == 1
    # Ownership and reading status are independent, including when edited together.
    updated = client.patch(path, json={'ownership': 'wishlist', 'status': 'read', 'title': 'Corrected title'}).json()
    assert updated['ownership'] == 'wishlist'
    assert updated['status'] == 'read'
    assert updated['title'] == 'Corrected title'
    assert client.delete(path).status_code == 204
    assert client.get('/api/books').json() == []


def test_ownership_defaults_and_validation(client):
    book = client.post('/api/books', json=BOOK).json()
    assert book['ownership'] == 'owned'
    path = f"/api/books/{book['id']}"
    for ownership in [None, 'pending', 'unknown', True]:
        assert client.patch(path, json={'ownership': ownership}).status_code == 422
    assert client.get('/api/books').json()[0] == book
    assert client.patch('/api/books/999', json={'ownership': 'owned'}).status_code == 404


def test_explicit_google_search_preserves_edition_metadata(client, monkeypatch):
    def volume(identifier, language='es', publisher='Anagrama', ebook=False, isbn='9788425423314'):
        return {'id': identifier, 'volumeInfo': {
            'title': 'El hombre en busca de sentido', 'authors': ['Viktor Frankl'],
            'language': language, 'publisher': publisher, 'publishedDate': '2015-06-01',
            'pageCount': 157, 'industryIdentifiers': [{'type': 'ISBN_13', 'identifier': isbn}],
            'imageLinks': {'thumbnail': 'https://books.google.com/books/content?id=example'},
        }, 'saleInfo': {'isEbook': ebook}}

    async def get(self, url, **kwargs):
        assert url == 'https://www.googleapis.com/books/v1/volumes'
        params = kwargs['params']
        assert params['langRestrict'] == 'es'
        assert params['orderBy'] == 'relevance'
        assert params['printType'] == 'books'
        assert params['q'] == 'Frankl inpublisher:"Anagrama"'
        return httpx.Response(200, json={'items': [
            volume('spanish_1'), volume('wrong_language', language='en'),
            volume('wrong_publisher', publisher='Other'), volume('ebook_1', ebook=True),
            volume('duplicate_isbn'), volume('../unsafe'),
        ]}, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx.AsyncClient, 'get', get)
    results = client.get('/api/search', params={'q': 'Frankl', 'publisher': 'Anagrama', 'provider': 'google_books'}).json()
    assert len(results) == 1
    edition = results[0]
    assert edition['source_id'] == 'GB:spanish_1'
    assert edition['isbn'] == '9788425423314'
    assert edition['year'] is None
    assert edition['publication_date'] == '2015-06-01'
    assert edition['number_of_pages'] == 157
    assert edition['cover_id'] is None
    assert edition['cover_url'].startswith('https://books.google.com/books/content?id=spanish_1&')
    assert edition['author_profiles'][0]['display_name'] == 'Viktor Frankl'
    saved = client.post('/api/books', json={**edition, 'ownership': 'wishlist'})
    assert saved.status_code == 201
    assert saved.json()['cover_url'] == edition['cover_url']
    assert saved.json()['publication_date'] == '2015-06-01'
    assert saved.json()['ownership'] == 'wishlist'
    with TestClient(module.app) as reopened:
        assert reopened.get('/api/books').json()[0] == saved.json()
    assert client.post('/api/books', json={**edition, 'source_id': 'OL123M'}).status_code == 409


def test_google_isbn_search_checks_actual_identifier_and_language(client, monkeypatch):
    async def get(self, url, **kwargs):
        assert kwargs['params']['q'] == 'isbn:9780141182803'
        return httpx.Response(200, json={'items': [
            {'id': 'matching', 'volumeInfo': {'title': 'Ulysses', 'language': 'en',
             'industryIdentifiers': [{'identifier': '0141182806'}]}},
            {'id': 'wrong', 'volumeInfo': {'title': 'Ulysses', 'language': 'en',
             'industryIdentifiers': [{'identifier': '9788425423314'}]}},
            {'id': 'unknown_language', 'volumeInfo': {'title': 'Ulysses',
             'industryIdentifiers': [{'identifier': '0141182806'}]}},
        ]}, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx.AsyncClient, 'get', get)
    results = client.get('/api/search', params={'q': '0-14-118280-6', 'language': 'en', 'provider': 'google_books'}).json()
    assert [book['source_id'] for book in results] == ['GB:matching']
    assert results[0]['cover_url'] is None


@pytest.mark.parametrize('status', [429, 403, 500])
def test_google_errors_are_explicit_and_do_not_silently_switch_provider(client, monkeypatch, status):
    async def get(self, url, **kwargs):
        assert url == 'https://www.googleapis.com/books/v1/volumes'
        return httpx.Response(status, json={'error': 'unavailable'}, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx.AsyncClient, 'get', get)
    result = client.get('/api/search', params={'q': 'Frankl', 'provider': 'google_books'})
    assert result.status_code == 502
    assert 'Google Books' in result.json()['detail']
    assert 'Open Library' in result.json()['detail']
    assert client.get('/api/search', params={'q': 'Frankl', 'provider': 'invalid'}).status_code == 422


def test_google_cover_rejects_external_urls(client):
    assert client.post('/api/books', json={**BOOK, 'source_id': 'GB:test_1',
        'cover_url': 'https://evil.test/book.jpg'}).status_code == 422
    assert client.post('/api/books', json={**BOOK, 'source_id': 'GB:../unsafe'}).status_code == 422


def test_normal_app_flow_uses_only_open_library(client, monkeypatch):
    async def edition(source_id):
        return {'isbn': '9780141182803', 'number_of_pages': 300}

    async def unexpected_google(*args, **kwargs):
        pytest.fail('Google Books must not be called by the default app flow')

    monkeypatch.setattr(module, 'open_library_metadata', edition)
    monkeypatch.setattr(module, 'google_books_metadata', unexpected_google)
    monkeypatch.setattr(module, 'search_google_books', unexpected_google)
    book = client.post('/api/books', json=BOOK).json()
    assert book['number_of_pages'] == 300
    preview = client.get(f"/api/books/{book['id']}/metadata").json()
    assert preview['source'] == 'open_library'
    assert 'Google' not in str(preview)


def test_old_missing_portrait_cache_is_refreshed_for_new_sources(client, monkeypatch):
    import json
    import time

    book = client.post('/api/books', json=BOOK).json()
    with module.connect() as db:
        db.execute('INSERT INTO author_portraits VALUES (?,?,?,?)',
                   (book['id'], module.normal_name(BOOK['author']),
                    json.dumps({'resolver_version': module.RESOLVER_VERSION - 1, 'portrait': None}), time.time()))
    calls = []

    async def resolve(source_id, name):
        calls.append(name)
        return {'photo_url': 'https://upload.wikimedia.org/a/photo.jpg',
                'source_url': 'https://en.wikipedia.org/wiki/Test_Author', 'source_label': 'Wikipedia'}

    monkeypatch.setattr(module, 'resolve_portrait', resolve)
    params = {'book_id': book['id'], 'name': BOOK['author']}
    assert client.get('/api/authors/portrait', params=params).json()['source_label'] == 'Wikipedia'
    assert client.get('/api/authors/portrait', params=params).json()['source_label'] == 'Wikipedia'
    assert len(calls) == 1


def test_rebound_host_cannot_read_library(client):
    client.post("/api/books", json=BOOK)
    assert client.get("/api/books", headers={"Host": "attacker.example:8000"}).status_code == 400
    assert client.get("/api/books", headers={"Host": "127.0.0.1:8000"}).status_code == 200
    assert client.get("/api/books", headers={"Host": "localhost:5173"}).status_code == 200


def test_database_uses_wal_and_connections_close(client):
    with module.connect() as db:
        assert db.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
    with pytest.raises(Exception, match="closed"):
        db.execute("SELECT 1")


def test_removing_book_clears_its_portrait_cache(client):
    book = client.post("/api/books", json=BOOK).json()
    with module.connect() as db:
        db.execute("INSERT INTO author_portraits VALUES (?,?,?,?)",
                   (book["id"], module.normal_name(BOOK["author"]), "{}", 0))
    assert client.delete(f"/api/books/{book['id']}").status_code == 204
    with module.connect() as db:
        assert db.execute("SELECT COUNT(*) FROM author_portraits").fetchone()[0] == 0


def test_spine_styles_match_frontend_catalog():
    import re
    import typing
    from pathlib import Path

    source = (Path(__file__).resolve().parent.parent / "web/src/spines.ts").read_text()
    catalog = source.split("export const spineStyles = {", 1)[1].split("\n};", 1)[0]
    frontend = set(re.findall(r'^  "?([a-z][a-z-]*)"?: \{', catalog, re.M))
    assert frontend == set(typing.get_args(module.SpineStyle))
