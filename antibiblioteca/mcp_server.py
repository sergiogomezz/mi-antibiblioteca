from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Any, Literal

from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations
from pydantic import Field

from antibiblioteca.app import BookInput, BookUpdate, Ownership, Status
from antibiblioteca.app import add_book as save_book
from antibiblioteca.app import app, books, change_status, lifespan, search
from antibiblioteca.catalog import normalized_text


@asynccontextmanager
async def library_lifespan(server: FastMCP) -> AsyncIterator[None]:
    async with lifespan(app):
        yield


mcp = FastMCP(
    "Mi antibiblioteca",
    instructions="Manage the same personal library and wishlist as the web app. "
    "Search the catalog before adding a book. Use the numeric saved book ID for updates.",
    lifespan=library_lifespan,
)


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def list_books(
    query: str = "",
    ownership: Ownership | None = None,
    status: Status | None = None,
    limit: Annotated[int, Field(ge=1, le=100)] = 25,
    offset: Annotated[int, Field(ge=0)] = 0,
) -> dict[str, Any]:
    """Find saved books and wishes by title or author, with optional filters."""
    term = normalized_text(query.strip())
    matches = [
        book for book in books()
        if (ownership is None or book["ownership"] == ownership)
        and (status is None or book["status"] == status)
        and term in normalized_text(f"{book['title']} {book['author']}")
    ]
    return {"total": len(matches), "offset": offset, "books": matches[offset:offset + limit]}


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True, openWorldHint=True))
async def search_catalog(
    query: Annotated[str, Field(min_length=2, max_length=200)],
    language: Literal["es", "en"] = "es",
    publisher: Annotated[str, Field(max_length=100)] = "",
) -> list[dict[str, Any]]:
    """Search Open Library by title, author or exact ISBN in the selected language."""
    return await search(q=query, language=language, publisher=publisher, provider="open_library")


@mcp.tool(annotations=ToolAnnotations(destructiveHint=False, openWorldHint=True))
async def add_book(book: BookInput) -> dict[str, Any]:
    """Save an edition returned by search_catalog. Pass its metadata as book and set ownership if adding a wish."""
    return await save_book(book)


@mcp.tool()
def update_book(book_id: Annotated[int, Field(gt=0)], changes: BookUpdate) -> dict[str, Any]:
    """Update a saved book by numeric ID. Pass only fields to change, such as status or ownership."""
    return change_status(book_id, changes)


if __name__ == "__main__":
    mcp.run(transport="stdio")
