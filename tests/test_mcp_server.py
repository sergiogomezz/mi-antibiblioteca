import httpx
import pytest
from mcp.shared.memory import create_connected_server_and_client_session

from antibiblioteca import app as module
from antibiblioteca.mcp_server import mcp

pytestmark = pytest.mark.anyio

BOOK = {
    "source_id": "OL123M",
    "title": "El hombre en busca de sentido",
    "author": "Viktor Emil Frankl",
    "publisher": "Herder",
    "isbn": "978-84-254-2331-4",
    "language": "spa",
}
WISH = {"source_id": "OL456M", "title": "La peste", "author": "Albert Camus", "ownership": "wishlist"}


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def client(tmp_path, monkeypatch):
    monkeypatch.setattr(module, "DB_PATH", tmp_path / "library.sqlite3")

    async def no_metadata(source_id):
        return {}

    async def no_image(url):
        raise AssertionError("MCP tools must not download portraits")

    monkeypatch.setattr(module, "open_library_metadata", no_metadata)
    monkeypatch.setattr(module, "download_portrait", no_image)
    async with create_connected_server_and_client_session(mcp) as session:
        yield session


async def call(client, name, **arguments):
    result = await client.call_tool(name, arguments)
    assert not result.isError, result.content[0].text
    data = result.structuredContent
    return data["result"] if set(data) == {"result"} else data


async def error(client, name, **arguments):
    result = await client.call_tool(name, arguments)
    assert result.isError
    return result.content[0].text


async def test_tools_are_listed_with_safety_hints(client):
    tools = {tool.name: tool for tool in (await client.list_tools()).tools}
    assert set(tools) == {
        "list_books", "get_book", "search_catalog", "add_book",
        "update_book", "remove_book", "set_author_name",
    }
    assert tools["get_book"].annotations.readOnlyHint
    assert tools["list_books"].annotations.readOnlyHint
    assert tools["remove_book"].annotations.destructiveHint
    assert tools["add_book"].annotations.destructiveHint is False
    assert "numeric ID" in tools["get_book"].description


async def test_add_get_update_and_remove_book(client):
    saved = await call(client, "add_book", book=BOOK)
    assert saved["title"] == "El hombre en busca de sentido"
    assert saved["isbn"] == "9788425423314"
    assert saved["ownership"] == "owned"

    assert await call(client, "get_book", book_id=saved["id"]) == saved

    updated = await call(client, "update_book", book_id=saved["id"], changes={"status": "read"})
    assert updated["status"] == "read"
    assert updated["ownership"] == "owned"

    removed = await call(client, "remove_book", book_id=saved["id"])
    assert removed["title"] == saved["title"]
    assert removed["status"] == "read"
    assert await call(client, "list_books") == {"total": 0, "offset": 0, "books": []}
    assert await error(client, "get_book", book_id=saved["id"]) == (
        "Error executing tool get_book: Libro no encontrado."
    )


async def test_api_errors_are_plain_messages(client):
    await call(client, "add_book", book=BOOK)
    assert await error(client, "add_book", book=BOOK) == (
        "Error executing tool add_book: Este libro ya está en tu biblioteca."
    )
    assert await error(client, "update_book", book_id=999, changes={"status": "read"}) == (
        "Error executing tool update_book: Libro no encontrado."
    )
    assert await error(client, "remove_book", book_id=999) == (
        "Error executing tool remove_book: Libro no encontrado."
    )
    message = await error(client, "update_book", book_id=1, changes={})
    assert message.endswith("Indica los datos del libro que quieres cambiar.")
    assert "422" not in message and "Traceback" not in message


async def test_update_book_rejects_clearing_required_fields(client):
    saved = await call(client, "add_book", book=BOOK)
    for changes in ({"status": None}, {"ownership": None}, {"title": None}, {"title": "  "}):
        await error(client, "update_book", book_id=saved["id"], changes=changes)
    book = await call(client, "get_book", book_id=saved["id"])
    assert (book["title"], book["status"], book["ownership"]) == (saved["title"], "pending", "owned")
    assert "valid ISBN" in await error(
        client, "update_book", book_id=saved["id"], changes={"isbn": "123"}
    )


async def test_list_books_matches_publisher_isbn_and_accents(client):
    book = await call(client, "add_book", book=BOOK)
    wish = await call(client, "add_book", book=WISH)

    async def ids(**arguments):
        return [found["id"] for found in (await call(client, "list_books", **arguments))["books"]]

    assert await ids(query="herder") == [book["id"]]
    assert await ids(query="978-84-254-2331-4") == [book["id"]]
    assert await ids(query="84254") == [book["id"]]
    assert await ids(query="BUSCA DE SENTIDO") == [book["id"]]
    assert await ids(query="camús") == [wish["id"]]
    assert await ids(query="Viktor Frankl") == [book["id"]]
    assert await ids(ownership="wishlist") == [wish["id"]]
    assert await ids(status="read") == []
    page = await call(client, "list_books", limit=1, offset=1)
    assert page["total"] == 2
    assert [found["id"] for found in page["books"]] == [book["id"]]


async def test_set_author_name_updates_display_and_sort(client):
    wish = await call(client, "add_book", book=WISH)
    updated = await call(
        client, "set_author_name", book_id=wish["id"], catalog_name="Albert Camus",
        display_name="A. Camus", sort_name="Camus, Albert",
    )
    assert updated["author_profiles"][0]["display_name"] == "A. Camus"
    assert updated["author_profiles"][0]["sort_name"] == "Camus, Albert"
    assert (await call(client, "list_books", query="a. camus"))["total"] == 1
    assert await error(
        client, "set_author_name", book_id=wish["id"], catalog_name="Someone Else",
        display_name="X", sort_name="X",
    ) == "Error executing tool set_author_name: Autor no vinculado a este libro."


async def test_search_catalog_uses_open_library(client, monkeypatch):
    async def get(self, url, **kwargs):
        assert kwargs["params"]["q"] == "(Ulysses) AND language:eng"
        return httpx.Response(
            200,
            json={"docs": [{
                "key": "/works/OL1W",
                "author_name": ["James Joyce"],
                "editions": {"docs": [{
                    "key": "/books/OL2M", "title": "Ulysses", "language": ["eng"],
                    "publisher": ["Penguin"], "isbn": ["0141182806"],
                }]},
            }]},
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    results = await call(client, "search_catalog", query="Ulysses", language="en")
    assert [(found["source_id"], found["isbn"]) for found in results] == [("OL2M", "9780141182803")]

    saved = await call(client, "add_book", book={**results[0], "ownership": "wishlist"})
    assert saved["ownership"] == "wishlist"


async def test_search_catalog_reports_unavailable_catalog(client, monkeypatch):
    async def get(self, url, **kwargs):
        raise httpx.ConnectError("offline")

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    assert await error(client, "search_catalog", query="Ulysses") == (
        "Error executing tool search_catalog: Open Library no responde ahora. Prueba de nuevo en un momento."
    )
