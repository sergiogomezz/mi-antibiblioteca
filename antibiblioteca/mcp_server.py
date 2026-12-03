import inspect
import re
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager, contextmanager
from functools import wraps
from typing import Annotated, Any, Literal

from fastapi import HTTPException
from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field

from antibiblioteca.app import AuthorPreference, BookInput, BookUpdate, Ownership, Status
from antibiblioteca.app import add_book as save_book
from antibiblioteca.app import app, books, change_status, lifespan, remove_book as delete_book
from antibiblioteca.app import save_author_preference, search
from antibiblioteca.catalog import normalized_text

BookId = Annotated[int, Field(gt=0, description="Numeric ID of a saved book.")]


@asynccontextmanager
async def library_lifespan(server: FastMCP) -> AsyncIterator[None]:
    async with lifespan(app):
        yield


mcp = FastMCP(
    "Mi antibiblioteca",
    instructions="Manage the same personal library and wishlist as the web app. "
    "Search the catalog before adding a book. Use the numeric saved book ID to read, update or remove it. "
    "Error messages come from the web app and may be in Spanish.",
    lifespan=library_lifespan,
)


@contextmanager
def api_errors():
    # Route functions report user-facing problems as HTTPException; expose only the message.
    try:
        yield
    except HTTPException as error:
        raise ToolError(str(error.detail)) from error


def library_tool(**annotations: Any) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    """Register a tool whose API errors reach the agent as plain tool errors."""

    def register(function: Callable[..., Any]) -> Callable[..., Any]:
        if inspect.iscoroutinefunction(function):
            @wraps(function)
            async def tool(*args: Any, **kwargs: Any) -> Any:
                with api_errors():
                    return await function(*args, **kwargs)
        else:
            @wraps(function)
            def tool(*args: Any, **kwargs: Any) -> Any:
                with api_errors():
                    return function(*args, **kwargs)
        mcp.tool(annotations=ToolAnnotations(**annotations))(tool)
        return function

    return register


def find_book(book_id: int) -> dict[str, Any]:
    book = next((book for book in books() if book["id"] == book_id), None)
    if book is None:
        raise HTTPException(404, "Libro no encontrado.")
    return book


def matches_query(book: dict[str, Any], term: str) -> bool:
    if not term:
        return True
    names = [profile["display_name"] for profile in book.get("author_profiles", [])]
    text = " ".join([book["title"], book["author"], *names, book.get("publisher") or ""])
    if term in normalized_text(text):
        return True
    isbn = re.sub(r"[\s-]", "", term)
    return bool(isbn and book.get("isbn") and isbn in book["isbn"].casefold())


@library_tool(readOnlyHint=True)
def list_books(
    query: Annotated[str, Field(max_length=200)] = "",
    ownership: Ownership | None = None,
    status: Status | None = None,
    limit: Annotated[int, Field(ge=1, le=100)] = 25,
    offset: Annotated[int, Field(ge=0)] = 0,
) -> dict[str, Any]:
    """Find saved books and wishes by title, author, publisher or ISBN, newest first, with optional filters."""
    term = normalized_text(query.strip())
    matches = [
        book for book in books()
        if (ownership is None or book["ownership"] == ownership)
        and (status is None or book["status"] == status)
        and matches_query(book, term)
    ]
    return {"total": len(matches), "offset": offset, "books": matches[offset:offset + limit]}


@library_tool(readOnlyHint=True)
def get_book(book_id: BookId) -> dict[str, Any]:
    """Return the full saved record of a book or wish by numeric ID."""
    return find_book(book_id)


@library_tool(readOnlyHint=True, openWorldHint=True)
async def search_catalog(
    query: Annotated[str, Field(min_length=2, max_length=200)],
    language: Literal["es", "en"] = "es",
    publisher: Annotated[str, Field(max_length=100)] = "",
) -> list[dict[str, Any]]:
    """Search Open Library by title, author or exact ISBN in the selected language."""
    return await search(q=query, language=language, publisher=publisher, provider="open_library")


@library_tool(destructiveHint=False, openWorldHint=True)
async def add_book(book: BookInput) -> dict[str, Any]:
    """Save an edition returned by search_catalog. Pass its metadata as book and set ownership if adding a wish."""
    return await save_book(book)


@library_tool(idempotentHint=True)
def update_book(book_id: BookId, changes: BookUpdate) -> dict[str, Any]:
    """Update a saved book by numeric ID. Pass only fields to change, such as status or ownership."""
    return change_status(book_id, changes)


@library_tool(destructiveHint=True)
def remove_book(book_id: BookId) -> dict[str, Any]:
    """Permanently delete a saved book or wish by numeric ID. Returns the removed record."""
    book = find_book(book_id)
    delete_book(book_id)
    return book


@library_tool(idempotentHint=True)
def set_author_name(
    book_id: BookId,
    catalog_name: Annotated[str, Field(min_length=1, max_length=1000, description="Author name as listed in the book's authors.")],
    display_name: Annotated[str, Field(min_length=1, max_length=200, description="Name shown for this author.")],
    sort_name: Annotated[str, Field(min_length=1, max_length=200, description="Name used for alphabetical order, e.g. 'Frankl, Viktor'.")],
) -> dict[str, Any]:
    """Set how an author of a saved book is displayed and sorted across the whole library. Returns the updated book."""
    save_author_preference(AuthorPreference(
        book_id=book_id, catalog_name=catalog_name, display_name=display_name, sort_name=sort_name,
    ))
    return find_book(book_id)


if __name__ == "__main__":
    mcp.run(transport="stdio")
