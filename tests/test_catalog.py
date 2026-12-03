import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from antibiblioteca import app as module
from antibiblioteca.catalog import CatalogUnavailable, InvalidIsbn, search_open_library


def edition(key, language="spa", **fields):
    return {"key": f"/books/{key}", "title": f"Title {key}", "language": [language], **fields}


def work(key, *editions, **fields):
    return {"key": f"/works/{key}", "author_name": ["Viktor Frankl"],
            "editions": {"docs": list(editions)}, **fields}


@pytest.fixture
def open_library(monkeypatch):
    """Serve canned Open Library search responses and record the queries sent."""
    state = {"docs": [], "status": 200, "payload": None, "queries": []}

    async def get(self, url, **kwargs):
        assert url == "https://openlibrary.org/search.json"
        state["queries"].append(kwargs["params"]["q"])
        payload = state["payload"] if state["payload"] is not None else {"docs": state["docs"]}
        return httpx.Response(state["status"], json=payload, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    return state


def search(query, language="es", publisher=""):
    return asyncio.run(search_open_library(query, language, publisher))


def test_only_editions_declaring_the_requested_language_are_offered(open_library):
    open_library["docs"] = [
        work("OL1W", edition("OL1M", "eng"), edition("OL2M", "ger"), {"key": "/books/OL3M"},
             edition("OL4M", "spa", publisher=["Herder"])),
        work("OL2W", edition("OL5M", "eng")),
    ]
    results = search("Frankl")
    assert [result["source_id"] for result in results] == ["OL4M"]
    assert results[0]["language"] == "spa"
    assert results[0]["title"] == "Title OL4M"
    assert open_library["queries"] == ["(Frankl) AND language:spa"]


def test_publisher_filter_normalizes_apostrophes_accents_and_case(open_library):
    open_library["docs"] = [work(
        "OL1W",
        edition("OL1M", "eng", publisher=["Penguin"]),
        edition("OL2M", "eng", publisher=["O'Reilly Media"]),
    ), work(
        "OL2W", edition("OL3M", "eng", publisher=["O’REILLY"]),
    ), work(
        "OL3W", edition("OL4M", "spa", publisher=["Editorial Herder"]),
    )]
    results = search("Python", "en", " O’Reilly ")
    assert [result["source_id"] for result in results] == ["OL2M", "OL3M"]
    assert open_library["queries"][-1] == '(Python) AND language:eng AND publisher:"O\'Reilly"'

    open_library["docs"] = [work("OL4W", edition("OL5M", publisher=["Ediciones Anagrama"]))]
    assert [result["source_id"] for result in search("Frankl", "es", "ANAGRAMÁ")] == ["OL5M"]


def test_publisher_quotes_are_escaped_in_the_query(open_library):
    search("Frankl", "es", 'Her"der\\')
    assert open_library["queries"][-1].endswith('AND publisher:"Her\\"der\\\\"')


@pytest.mark.parametrize("query", ["0-14-118280-6", "978 0 14 118280 3", "9780141182803"])
def test_isbn_queries_match_the_exact_edition(open_library, query):
    open_library["docs"] = [
        work("OL1W", edition("OL1M", "eng", isbn=["9788425423314"]),
             edition("OL2M", "eng", isbn=["0141182806"])),
        work("OL2W", edition("OL3M", "eng", isbn=["9780141182803"])),
    ]
    results = search(query, "en")
    assert [result["source_id"] for result in results] == ["OL2M"]
    assert results[0]["isbn"] == "9780141182803"
    assert open_library["queries"] == ["isbn:9780141182803 AND language:eng"]


def test_isbn_query_without_matching_identifier_returns_nothing(open_library):
    open_library["docs"] = [work("OL1W", edition("OL1M", "eng", isbn=["9788425423314"]))]
    assert search("0141182806", "en") == []


def test_isbn_shaped_query_with_bad_checksum_is_rejected_without_a_request(open_library):
    with pytest.raises(InvalidIsbn):
        search("0141182805")
    assert open_library["queries"] == []


def test_one_edition_per_work_and_no_repeated_editions(open_library):
    open_library["docs"] = [
        work("OL1W", edition("OL1M", isbn=["8425423317"]), edition("OL2M")),
        work("OL1W", edition("OL3M")),
        work("OL2W", edition("OL1M"), edition("OL4M")),
        work("bad-id", edition("OL5M")),
    ]
    results = search("Frankl")
    assert [result["source_id"] for result in results] == ["OL1M", "OL4M", "OL5M"]
    assert [result["work_id"] for result in results] == ["OL1W", "OL2W", None]
    assert results[0]["isbn"] == "9788425423314"


@pytest.mark.parametrize("years, expected", [
    ([1946], "1946"), (["2004"], "2004"), ([1946, 2004], None), ([], None), ([946], None), (["s.f."], None),
])
def test_edition_year_is_shown_only_when_unambiguous(open_library, years, expected):
    open_library["docs"] = [work("OL1W", edition("OL1M", publish_year=years), first_publish_year=1946)]
    result = search("Frankl")[0]
    assert result["publication_date"] == expected
    assert result["year"] == 1946


def test_missing_metadata_uses_explicit_placeholders(open_library):
    open_library["docs"] = [{"key": "/works/OL1W", "editions": {"docs": [{"key": "/books/OL1M", "language": ["spa"]}]}}]
    result = search("Frankl")[0]
    assert result["title"] == "Sin título"
    assert result["author"] == "Autor desconocido"
    assert result["authors"] == []
    assert result["publisher"] is None and result["isbn"] is None and result["cover_id"] is None


@pytest.mark.parametrize("status, payload", [
    (503, {"docs": []}), (200, {"error": "maintenance"}), (200, {"docs": None}), (200, ["not", "an", "object"]),
])
def test_failed_or_malformed_responses_make_the_catalog_unavailable(open_library, status, payload):
    open_library["status"] = status
    open_library["payload"] = payload
    with pytest.raises(CatalogUnavailable):
        search("Frankl")


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(module, "DB_PATH", tmp_path / "library.sqlite3")
    with TestClient(module.app) as client:
        yield client


@pytest.mark.parametrize("payload", [{"docs": None}, ["not", "an", "object"]])
def test_search_route_reports_unavailable_catalog_as_502(client, open_library, payload):
    open_library["status"] = 503
    response = client.get("/api/search", params={"q": "Frankl"})
    assert response.status_code == 502
    assert response.json()["detail"] == "Open Library no responde ahora. Prueba de nuevo en un momento."
    # Malformed answers used to escape as an unhandled 500.
    open_library["status"] = 200
    open_library["payload"] = payload
    assert client.get("/api/search", params={"q": "Frankl"}).status_code == 502


def test_search_route_rejects_invalid_isbn(client, open_library):
    response = client.get("/api/search", params={"q": "0141182805"})
    assert response.status_code == 422
    assert response.json()["detail"] == "Escribe un ISBN válido."
