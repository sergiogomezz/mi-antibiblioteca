import json
import os
import re
import sqlite3
import time
from contextlib import asynccontextmanager
from hashlib import sha256
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from antibiblioteca.catalog import CatalogUnavailable, normalized_text, search_google_books
from antibiblioteca.authors import identity_key, normal_name, present_authors
from antibiblioteca.metadata import (
    MetadataUnavailable, google_books_metadata, normalize_amazon_url,
    normalize_isbn, open_library_metadata,
)
from antibiblioteca.portraits import RESOLVER_VERSION, download_portrait, resolve_portrait
from antibiblioteca.titles import normalize_title

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.environ.get("ANTIBIBLIOTECA_DB", ROOT / "data/library.sqlite3"))
Status = Literal["pending", "reading", "read"]
Ownership = Literal["owned", "wishlist"]
SpineStyle = Literal[
    "neutral",
    "herder",
    "herder-green",
    "anagrama",
    "anagrama-compactos",
    "alianza",
    "acantilado",
    "penguin-classics",
    "penguin-orange",
]


def connect():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    return db


@asynccontextmanager
async def lifespan(app):
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS books (
            id INTEGER PRIMARY KEY, source_id TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL, author TEXT NOT NULL, year INTEGER,
            cover_id INTEGER, status TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""")
        columns = {row[1] for row in db.execute("PRAGMA table_info(books)")}
        for column in ("publisher", "language", "isbn", "amazon_url", "cover_url", "publication_date"):
            if column not in columns:
                db.execute(f"ALTER TABLE books ADD COLUMN {column} TEXT")
        if "ownership" not in columns:
            db.execute("ALTER TABLE books ADD COLUMN ownership TEXT NOT NULL DEFAULT 'owned' CHECK (ownership IN ('owned', 'wishlist'))")
        if "authors_json" not in columns:
            db.execute("ALTER TABLE books ADD COLUMN authors_json TEXT")
        if "spine_style" not in columns:
            db.execute("ALTER TABLE books ADD COLUMN spine_style TEXT")
        if "number_of_pages" not in columns:
            db.execute("ALTER TABLE books ADD COLUMN number_of_pages INTEGER")
        db.execute(
            "CREATE TABLE IF NOT EXISTS author_portraits (book_id INTEGER, name TEXT, payload TEXT, checked_at REAL, PRIMARY KEY(book_id,name))"
        )
        db.execute(
            "CREATE TABLE IF NOT EXISTS author_preferences (key TEXT PRIMARY KEY, display_name TEXT NOT NULL, sort_name TEXT NOT NULL)"
        )
        db.execute("""CREATE TABLE IF NOT EXISTS author_portrait_images (
            author_key TEXT PRIMARY KEY, digest TEXT NOT NULL, resolver_version INTEGER NOT NULL,
            payload TEXT NOT NULL, media_type TEXT NOT NULL, image BLOB NOT NULL
        )""")
        db.execute(
            "CREATE INDEX IF NOT EXISTS author_portrait_images_digest ON author_portrait_images (digest)"
        )
    yield


app = FastAPI(title="Mi antibiblioteca", lifespan=lifespan)


@app.middleware("http")
async def local_writes(request: Request, call_next):
    # A foreign web page must not write to a local user's library.
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("origin")
        allowed = {
            f"http://{host}:{port}"
            for host in ("localhost", "127.0.0.1")
            for port in (8000, 5173)
        }
        if origin and origin not in allowed:
            return JSONResponse({"detail": "Origen no permitido"}, status_code=403)
    return await call_next(request)


class BookLinks(BaseModel):
    isbn: str | None = Field(default=None, max_length=32)
    amazon_url: str | None = Field(default=None, max_length=2000)

    @field_validator("isbn")
    @classmethod
    def validate_isbn(cls, value):
        if value is None or not value.strip():
            return None
        normalized = normalize_isbn(value)
        if not normalized:
            raise ValueError("Enter a valid ISBN-10 or ISBN-13.")
        return normalized

    @field_validator("amazon_url")
    @classmethod
    def validate_amazon_url(cls, value):
        return normalize_amazon_url(value)


class BookInput(BookLinks):
    source_id: str = Field(pattern=r"^(?:OL\d+[WM]|GB:[A-Za-z0-9_-]{1,128})$")
    title: str = Field(min_length=1, max_length=1000)
    author: str = Field(min_length=1, max_length=1000)
    authors: list[str] | None = Field(default=None, max_length=100)
    year: int | None = None
    cover_id: int | None = Field(default=None, gt=0)
    cover_url: str | None = Field(default=None, max_length=2000)
    publication_date: str | None = Field(default=None, pattern=r"^\d{4}(?:-\d{2}){0,2}$")

    @field_validator("cover_url")
    @classmethod
    def validate_cover_url(cls, value):
        if value is None:
            return None
        parsed = urlsplit(value)
        if parsed.scheme != "https" or parsed.netloc != "books.google.com" or parsed.path != "/books/content":
            raise ValueError("Use a Google Books cover URL.")
        return value

    status: Status = "pending"
    ownership: Ownership = "owned"
    publisher: str | None = Field(default=None, max_length=1000)
    language: Literal["spa", "eng"] | None = None
    number_of_pages: int | None = Field(default=None, gt=0, le=20000)
    spine_style: SpineStyle | None = None


class BookUpdate(BookLinks):
    title: str | None = Field(default=None, min_length=1, max_length=1000)
    status: Status | None = None
    ownership: Ownership | None = None
    number_of_pages: int | None = Field(default=None, gt=0, le=20000)
    spine_style: SpineStyle | None = None


@app.get("/api/search")
async def search(
    q: str = Query(min_length=2, max_length=200),
    language: Literal["es", "en"] = "es",
    publisher: str = Query(default="", max_length=100),
    provider: Literal["google_books", "open_library"] = "open_library",
):
    query = q.strip()
    if len(query) < 2:
        raise HTTPException(422, "Escribe un título, autor o ISBN.")
    if provider == "google_books":
        try:
            results = await search_google_books(query, language, publisher)
        except CatalogUnavailable as error:
            messages = {
                "quota": "Google Books ha alcanzado el límite de consultas. Prueba más tarde o selecciona Open Library.",
                "credentials": "Google Books no permite la consulta. Revisa la configuración de su clave API o selecciona Open Library.",
                "unavailable": "Google Books no responde ahora. Prueba de nuevo o selecciona Open Library.",
            }
            raise HTTPException(502, messages[error.reason])
        with connect() as db:
            prefs = author_preferences(db)
        return [present_authors(result, prefs) for result in results]
    isbn = re.sub(r"[\s-]", "", query)
    is_isbn = re.fullmatch(r"(\d{13}|\d{9}[\dXx])", isbn)
    exact_isbn = normalize_isbn(isbn) if is_isbn else None
    if is_isbn and not exact_isbn:
        raise HTTPException(422, "Escribe un ISBN válido.")
    term = f"isbn:{exact_isbn}" if exact_isbn else f"({query})"
    code = {"es": "spa", "en": "eng"}[language]
    term += f" AND language:{code}"
    if publisher.strip():
        escaped = publisher.strip().replace("\\", "\\\\").replace('"', '\\"')
        term += f' AND publisher:"{escaped}"'
    params = {
        "q": term,
        "limit": 12,
        "lang": language,
        "fields": "key,author_name,first_publish_year,editions,editions.key,editions.title,editions.language,editions.publisher,editions.cover_i,editions.isbn,editions.publish_year",
    }
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.get(
                "https://openlibrary.org/search.json",
                params=params,
                headers={"User-Agent": "MiAntibiblioteca/0.1 (personal local library)"},
            )
            response.raise_for_status()
            docs = response.json()["docs"]
    except (httpx.HTTPError, ValueError, KeyError):
        raise HTTPException(
            502, "Open Library no responde ahora. Prueba de nuevo en un momento."
        )
    results = []
    seen_works = set()
    seen_editions = set()
    publisher_filter = normalized_text(publisher.strip())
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
            if publisher_filter and not any(publisher_filter in normalized_text(name) for name in publishers):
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
            results.append(
                {
                    "source_id": source_id,
                    "work_id": work_id if re.fullmatch(r"OL\d+W", work_id) else None,
                    "title": edition.get("title", "Sin título"),
                    "author": ", ".join(doc.get("author_name", []))
                    or "Autor desconocido",
                    "authors": doc.get("author_name", []),
                    "year": doc.get("first_publish_year"),
                    "publication_date": str(edition_year) if edition_year else None,
                    "cover_id": edition.get("cover_i"),
                    "publisher": ", ".join(publishers) or None,
                    "language": code,
                    "isbn": exact_isbn or next(iter(identifiers), None),
                }
            )
            break
        if exact_isbn and results:
            break
    with connect() as db:
        prefs = author_preferences(db)
    return [present_authors(result, prefs) for result in results]


def author_preferences(db):
    return {
        row["key"]: dict(row) for row in db.execute("SELECT * FROM author_preferences")
    }


def local_portrait(row):
    return {**json.loads(row["payload"]), "photo_url": f"/api/authors/portrait-image/{row['digest']}"}


def book_record(row, db, preferences=None, portraits=None):
    record = dict(row)
    raw = record.pop("authors_json", None)
    record["authors"] = json.loads(raw) if raw else [record["author"]]
    record = present_authors(record, author_preferences(db) if preferences is None else preferences)
    for profile in record["author_profiles"]:
        if portraits is None:
            image = db.execute(
                "SELECT digest,payload FROM author_portrait_images WHERE author_key=? AND resolver_version=?",
                (profile["key"], RESOLVER_VERSION),
            ).fetchone()
            portrait = local_portrait(image) if image else None
        else:
            portrait = portraits.get(profile["key"])
        if portrait:
            profile["portrait"] = portrait
    return record


@app.get("/api/books")
def books():
    with connect() as db:
        preferences = author_preferences(db)
        portraits = {
            row["author_key"]: local_portrait(row)
            for row in db.execute(
                "SELECT author_key,digest,payload FROM author_portrait_images WHERE resolver_version=?",
                (RESOLVER_VERSION,),
            )
        }
        return [
            book_record(row, db, preferences, portraits)
            for row in db.execute("SELECT * FROM books ORDER BY id DESC")
        ]


class AuthorPreference(BaseModel):
    book_id: int
    catalog_name: str = Field(min_length=1, max_length=1000)
    display_name: str = Field(min_length=1, max_length=200)
    sort_name: str = Field(min_length=1, max_length=200)


@app.put("/api/authors/preference")
def save_author_preference(preference: AuthorPreference):
    if not preference.display_name.strip() or not preference.sort_name.strip():
        raise HTTPException(422, "Indica nombre y apellido de ordenación.")
    with connect() as db:
        row = db.execute(
            "SELECT * FROM books WHERE id=?", (preference.book_id,)
        ).fetchone()
        if not row or normal_name(preference.catalog_name) not in {
            normal_name(n) for n in book_record(row, db)["authors"]
        }:
            raise HTTPException(404, "Autor no vinculado a este libro.")
        db.execute(
            "INSERT OR REPLACE INTO author_preferences VALUES (?,?,?)",
            (
                identity_key(preference.catalog_name),
                preference.display_name.strip(),
                preference.sort_name.strip(),
            ),
        )
    return books()


@app.get("/api/authors/portrait")
async def portrait(book_id: int, name: str = Query(min_length=1, max_length=1000)):
    with connect() as db:
        row = db.execute("SELECT * FROM books WHERE id=?", (book_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Libro no encontrado.")
        book = book_record(row, db)
        profile = next((profile for profile in book["author_profiles"]
                        if normal_name(profile["catalog_name"]) == normal_name(name)), None)
        if profile is None:
            raise HTTPException(404, "Autor no vinculado a este libro.")
        if "portrait" in profile:
            return profile["portrait"]
        cached = db.execute(
            "SELECT payload,checked_at FROM author_portraits WHERE book_id=? AND name=?",
            (book_id, normal_name(name)),
        ).fetchone()
        result = None
        cache_hit = False
        if cached:
            payload = json.loads(cached["payload"])
            if isinstance(payload, dict) and payload.get("resolver_version") == RESOLVER_VERSION:
                result = payload.get("portrait")
                max_age = 7 * 86400 if result else 15 * 60
                cache_hit = time.time() - cached["checked_at"] < max_age
    if not cache_hit:
        try:
            result = await resolve_portrait(book["source_id"], name)
        except (httpx.HTTPError, ValueError, TypeError, KeyError, AttributeError):
            raise HTTPException(502, "Retrato no disponible ahora.")
        with connect() as db:
            db.execute(
                "INSERT OR REPLACE INTO author_portraits VALUES (?,?,?,?)",
                (book_id, normal_name(name), json.dumps({"resolver_version": RESOLVER_VERSION, "portrait": result}), time.time()),
            )
    if not result:
        return None
    try:
        downloaded = await download_portrait(result["photo_url"])
    except (httpx.HTTPError, httpx.InvalidURL):
        downloaded = None
    if not downloaded:
        return result
    image, media_type = downloaded
    digest = sha256(image).hexdigest()
    payload = json.dumps(result)
    with connect() as db:
        db.execute(
            """INSERT INTO author_portrait_images VALUES (?,?,?,?,?,?)
               ON CONFLICT(author_key) DO UPDATE SET digest=excluded.digest,
               resolver_version=excluded.resolver_version, payload=excluded.payload,
               media_type=excluded.media_type, image=excluded.image
               WHERE author_portrait_images.resolver_version != excluded.resolver_version""",
            (profile["key"], digest, RESOLVER_VERSION, payload, media_type, image),
        )
        saved = db.execute(
            "SELECT digest,payload FROM author_portrait_images WHERE author_key=?", (profile["key"],),
        ).fetchone()
    return local_portrait(saved)


@app.get("/api/authors/portrait-image/{digest}")
def portrait_image(digest: str):
    with connect() as db:
        row = db.execute(
            "SELECT media_type,image FROM author_portrait_images WHERE digest=?", (digest,),
        ).fetchone()
    if row is None:
        raise HTTPException(404, "Retrato no disponible ahora.")
    return Response(row["image"], media_type=row["media_type"], headers={
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
    })


@app.post("/api/books", status_code=201)
async def add_book(book: BookInput):
    title = normalize_title(book.title, book.language)
    if not title:
        raise HTTPException(422, "Escribe un título.")
    with connect() as db:
        if db.execute(
            "SELECT id FROM books WHERE source_id=? OR (isbn IS NOT NULL AND isbn=?)",
            (book.source_id, book.isbn),
        ).fetchone():
            raise HTTPException(409, "Este libro ya está en tu biblioteca.")
    edition = await open_library_metadata(book.source_id)
    isbn = book.isbn or edition.get("isbn")
    google = None
    if book.source_id.startswith("GB:") and isbn and book.number_of_pages is None:
        try:
            google = await google_books_metadata(isbn, book.language)
        except MetadataUnavailable:
            pass
    pages = book.number_of_pages
    if pages is None:
        same_edition = not book.isbn or book.isbn == edition.get("isbn")
        pages = (google or {}).get("number_of_pages")
        if pages is None and same_edition:
            pages = edition.get("number_of_pages")
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT id FROM books WHERE source_id=? OR (isbn IS NOT NULL AND isbn=?)", (book.source_id, isbn)).fetchone():
            raise HTTPException(409, "Esta edición ya está guardada en tu biblioteca o en deseos.")
        try:
            cursor = db.execute(
                "INSERT INTO books (source_id,title,author,year,cover_id,status,publisher,language,number_of_pages,spine_style,authors_json,isbn,amazon_url,ownership,cover_url,publication_date) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    book.source_id,
                    title,
                    book.author,
                    book.year,
                    book.cover_id,
                    book.status,
                    book.publisher,
                    book.language,
                    pages,
                    book.spine_style,
                    json.dumps(
                        [
                            name.strip()
                            for name in (book.authors or [book.author])
                            if name.strip()
                        ]
                        or [book.author],
                        ensure_ascii=False,
                    ),
                    isbn,
                    book.amazon_url,
                    book.ownership,
                    book.cover_url,
                    book.publication_date,
                ),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Este libro ya está en tu biblioteca.")
        return book_record(
            db.execute("SELECT * FROM books WHERE id=?", (cursor.lastrowid,)).fetchone(), db
        )


@app.get("/api/books/{book_id}/metadata")
async def lookup_book_metadata(
    book_id: int, isbn: str | None = Query(default=None, max_length=32),
    provider: Literal["open_library", "google_books"] = "open_library",
):
    with connect() as db:
        row = db.execute("SELECT * FROM books WHERE id=?", (book_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Libro no encontrado.")
        book = dict(row)
    if isbn is not None and not normalize_isbn(isbn):
        raise HTTPException(422, "Escribe un ISBN válido.")
    if provider == "open_library":
        edition = await open_library_metadata(book["source_id"])
        identifier = normalize_isbn(isbn) if isbn else book["isbn"] or edition.get("isbn")
        if not edition:
            raise HTTPException(404, "No se encontraron datos de esta edición en Open Library.")
        same_edition = not identifier or identifier == edition.get("isbn")
        if not same_edition:
            raise HTTPException(404, "El ISBN no coincide con esta edición de Open Library.")
        return {"isbn": identifier, "number_of_pages": edition.get("number_of_pages"),
                "source": "open_library", "source_url": f"https://openlibrary.org/books/{book['source_id']}"}

    identifier = normalize_isbn(isbn) if isbn else book["isbn"]
    edition = {}
    if not identifier:
        edition = await open_library_metadata(book["source_id"])
        identifier = edition.get("isbn")
    if not identifier:
        raise HTTPException(404, "No se encontró el ISBN de esta edición. Puedes introducirlo en la ficha.")
    notice = None
    try:
        metadata = await google_books_metadata(identifier, book["language"])
    except MetadataUnavailable:
        metadata = None
        notice = "Google Books no está disponible ahora; se han consultado los datos de Open Library."
    if metadata:
        return metadata
    if not edition:
        edition = await open_library_metadata(book["source_id"])
    same_edition = edition.get("isbn") == identifier
    return {
        "isbn": identifier,
        "number_of_pages": edition.get("number_of_pages") if same_edition else None,
        "source": "open_library" if same_edition else None,
        "source_url": f"https://openlibrary.org/books/{book['source_id']}" if same_edition else None,
        "notice": notice,
    }


@app.patch("/api/books/{book_id}")
def change_status(book_id: int, update: BookUpdate):
    values = update.model_dump(exclude_unset=True)
    if not values or any(field in values and values[field] is None for field in ("status", "ownership")):
        raise HTTPException(422, "Indica los datos del libro que quieres cambiar.")
    if "title" in values and not (values["title"] or "").strip():
        raise HTTPException(422, "Escribe un título.")
    assignments = ", ".join(f"{column}=?" for column in values)
    with connect() as db:
        if "title" in values:
            db.execute("BEGIN IMMEDIATE")
            book = db.execute("SELECT language FROM books WHERE id=?", (book_id,)).fetchone()
            if book is None:
                raise HTTPException(404, "Libro no encontrado.")
            values["title"] = normalize_title(values["title"], book["language"])
        if not db.execute(
            f"UPDATE books SET {assignments} WHERE id=?", (*values.values(), book_id)
        ).rowcount:
            raise HTTPException(404, "Libro no encontrado.")
        return book_record(
            db.execute("SELECT * FROM books WHERE id=?", (book_id,)).fetchone(), db
        )


@app.delete("/api/books/{book_id}", status_code=204)
def remove_book(book_id: int):
    with connect() as db:
        if not db.execute("DELETE FROM books WHERE id=?", (book_id,)).rowcount:
            raise HTTPException(404, "Libro no encontrado.")


if (ROOT / "web/dist").exists():
    app.mount("/", StaticFiles(directory=ROOT / "web/dist", html=True), name="web")
