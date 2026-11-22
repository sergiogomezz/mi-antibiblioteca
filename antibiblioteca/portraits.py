"""Resolve author portraits through book references and verified public sources."""

import asyncio
import re
import time
from urllib.parse import quote, urlsplit

import httpx

from antibiblioteca.authors import identity_key, normal_name, normalize_author_display_name

_lock = asyncio.Lock()
_next_request = 0.0
RESOLVER_VERSION = 5
HEADERS = {"User-Agent": "MiAntibiblioteca/0.1 (personal local library; author portrait lookup)"}

# Each source identifies the person pictured.
VERIFIED_PORTRAITS = {
    "sebastian raschka": {
        "photo_url": "https://sebastianraschka.com/images/logos/photo-2021-08-25_compressed.webp",
        "source_url": "https://sebastianraschka.com/about/",
        "source_label": "Official website",
        "object_position": "100% center",
    },
    "viktor emil frankl": {
        "photo_url": "https://upload.wikimedia.org/wikipedia/commons/f/fe/Viktor_Frankl2.jpg",
        "source_url": "https://commons.wikimedia.org/wiki/File:Viktor_Frankl2.jpg",
        "source_label": "Wikimedia Commons",
        "credit": "Franz Vesely · CC BY-SA 3.0 DE",
    },
    "fiódor dostoievski": {
        "photo_url": "https://upload.wikimedia.org/wikipedia/commons/5/58/Dostoevskij_1872.jpg",
        "source_url": "https://commons.wikimedia.org/wiki/File:Dostoevskij_1872.jpg",
        "source_label": "Wikimedia Commons",
        "credit": "Vasily Perov",
    },
    "mariano sigman": {
        "photo_url": "https://jafestival.com/wp-content/uploads/Mariano-Sigman-%C2%A9Elvira-Megias-480x379.jpg",
        "source_url": "https://jafestival.com/en/participant/mariano-sigman/",
        "source_label": "Ja! Festival",
        "credit": "Elvira Megías",
    },
    "santiago bilinkis": {
        "photo_url": "https://upload.wikimedia.org/wikipedia/commons/7/7e/Santiago_Bilinkis.jpg",
        "source_url": "https://commons.wikimedia.org/wiki/File:Santiago_Bilinkis.jpg",
        "source_label": "Wikimedia Commons",
        "credit": "Todo Noticias · CC BY 3.0",
    },
}

PORTRAIT_HOSTS = {
    "covers.openlibrary.org", "commons.wikimedia.org", "upload.wikimedia.org",
    "thumb.wikimedia.org", "archive.org",
    *(urlsplit(portrait["photo_url"]).hostname for portrait in VERIFIED_PORTRAITS.values()),
}
MAX_PORTRAIT_BYTES = 5 * 1024 * 1024


async def download_portrait(url: str) -> tuple[bytes, str] | None:
    async with httpx.AsyncClient(timeout=8, headers=HEADERS) as client:
        request = client.build_request("GET", url)
        for _ in range(5):
            host = request.url.host
            if (request.url.scheme != "https" or request.url.userinfo
                    or request.url.port not in (None, 443)
                    or not (host in PORTRAIT_HOSTS or host.endswith(".archive.org"))):
                return None
            response = await client.send(request, stream=True)
            try:
                if response.next_request is not None:
                    request = response.next_request
                    continue
                response.raise_for_status()
                data = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(data) + len(chunk) > MAX_PORTRAIT_BYTES:
                        return None
                    data.extend(chunk)
            finally:
                await response.aclose()

            if data.startswith(b"\xff\xd8\xff"):
                return bytes(data), "image/jpeg"
            if data.startswith(b"\x89PNG\r\n\x1a\n"):
                return bytes(data), "image/png"
            if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
                return bytes(data), "image/webp"
            if data.startswith((b"GIF87a", b"GIF89a")):
                return bytes(data), "image/gif"
            return None
    return None


def entity_values(entity: dict, property_id: str) -> list:
    values = []
    for claim in entity.get("claims", {}).get(property_id, []):
        value = claim.get("mainsnak", {}).get("datavalue", {}).get("value")
        if value is not None:
            values.append(value)
    return values


def entity_names(entity: dict) -> set[str]:
    names = [label.get("value", "") for label in entity.get("labels", {}).values()]
    names += [alias.get("value", "") for aliases in entity.get("aliases", {}).values() for alias in aliases]
    return {normal_name(name) for name in names if isinstance(name, str)}


async def wikidata_portrait(client, entity_id: str, name: str, author_id: str | None, trusted_id=False):
    if not re.fullmatch(r"Q\d+", entity_id):
        return None
    response = await client.get(f"https://www.wikidata.org/wiki/Special:EntityData/{entity_id}.json")
    response.raise_for_status()
    entity = response.json().get("entities", {}).get(entity_id, {})
    if normal_name(name) not in entity_names(entity):
        return None
    if not trusted_id and author_id not in entity_values(entity, "P648"):
        return None
    if not any(isinstance(value, dict) and value.get("id") == "Q5" for value in entity_values(entity, "P31")):
        return None
    images = [value for value in entity_values(entity, "P18") if isinstance(value, str)]
    if not images:
        return None
    filename = quote(images[0].replace(" ", "_"), safe="")
    return {
        "photo_url": f"https://commons.wikimedia.org/wiki/Special:FilePath/{filename}?width=400",
        "source_url": f"https://commons.wikimedia.org/wiki/File:{filename}",
        "identity_url": f"https://www.wikidata.org/wiki/{entity_id}",
        "source_label": "Wikimedia Commons",
    }


def mentions_book(text: str, titles: list[str]) -> bool:
    def normalize(value):
        return " ".join(re.sub(r"[^\w\s]", " ", normal_name(value)).split())
    text = f" {normalize(text)} "
    return any(len(normalize(title)) >= 12 and f" {normalize(title)} " in text for title in titles)


async def resolve_external_portrait(name: str, author: dict | None, titles: list[str]):
    verified = VERIFIED_PORTRAITS.get(identity_key(name))
    if verified:
        return dict(verified)
    author = author or {}
    author_id = author.get("key", "").split("/")[-1] or None
    remote_ids = author.get("remote_ids") or {}
    entity_id = remote_ids.get("wikidata") if isinstance(remote_ids, dict) else None
    query_name = normalize_author_display_name(name)
    async with httpx.AsyncClient(timeout=8, headers=HEADERS) as client:
        if isinstance(entity_id, str):
            try:
                result = await wikidata_portrait(client, entity_id, name, author_id, trusted_id=True)
                if result:
                    return result
            except (httpx.HTTPError, ValueError, TypeError, AttributeError, KeyError):
                pass
        # A page title or redirect is only a candidate. Verify it against the
        # catalog ID or a reference to the linked book before using its image.
        for language in ("en", "es"):
            try:
                response = await client.get(f"https://{language}.wikipedia.org/w/api.php", params={
                    "action": "query", "format": "json", "formatversion": 2,
                    "titles": query_name, "redirects": 1, "prop": "pageimages|pageprops|extracts",
                    "piprop": "thumbnail", "pithumbsize": 400, "explaintext": 1, "exintro": 1,
                })
                response.raise_for_status()
                query = response.json().get("query", {})
                redirect_names = {
                    normal_name(redirect["to"])
                    for redirect in query.get("redirects", [])
                    if normal_name(redirect["from"]) == normal_name(query_name)
                }
                for page in query.get("pages", []):
                    title = page.get("title", "")
                    base_name = re.sub(r"\s*\([^)]*\)$", "", title)
                    if page.get("missing") or (
                        normal_name(base_name) != normal_name(name)
                        and normal_name(title) not in redirect_names
                    ):
                        continue
                    props = page.get("pageprops") or {}
                    if "disambiguation" in props:
                        continue
                    candidate_id = props.get("wikibase_item")
                    if candidate_id and author_id:
                        try:
                            result = await wikidata_portrait(client, candidate_id, base_name, author_id)
                            if result:
                                return result
                        except (httpx.HTTPError, ValueError, TypeError, AttributeError, KeyError):
                            pass
                    thumbnail = (page.get("thumbnail") or {}).get("source", "")
                    image_url = urlsplit(thumbnail)
                    if (image_url.scheme == "https" and image_url.hostname in ("upload.wikimedia.org", "thumb.wikimedia.org")
                            and mentions_book(page.get("extract", ""), titles)):
                        return {"photo_url": thumbnail,
                                "source_url": f"https://{language}.wikipedia.org/wiki/{quote(title.replace(' ', '_'))}",
                                "source_label": "Wikipedia"}
            except (httpx.HTTPError, ValueError, TypeError, AttributeError, KeyError):
                continue
    return None


async def resolve_portrait(source_id: str, name: str) -> dict | None:
    verified_authors = []
    titles = []
    if re.fullmatch(r"OL\d+[WM]", source_id):
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                async def get(key):
                    global _next_request
                    async with _lock:
                        await asyncio.sleep(max(0, _next_request - time.monotonic()))
                        _next_request = time.monotonic() + 1.05
                        response = await client.get(f"https://openlibrary.org{key}.json", headers=HEADERS)
                        response.raise_for_status()
                        return response.json()
                kind = "books" if source_id.endswith("M") else "works"
                record = await get(f"/{kind}/{source_id}")
                if isinstance(record.get("title"), str):
                    titles.append(record["title"])
                refs = record.get("authors") or []
                if not refs:
                    works = record.get("works") or []
                    if works and re.fullmatch(r"/works/OL\d+W", works[0].get("key", "")):
                        record = await get(works[0]["key"])
                        if isinstance(record.get("title"), str):
                            titles.append(record["title"])
                        refs = record.get("authors") or []
                for ref in refs[:10]:
                    key = ref.get("author", ref).get("key", "")
                    if not re.fullmatch(r"/authors/OL\d+A", key):
                        continue
                    author = await get(key)
                    author["key"] = key
                    names = [author.get("name", ""), *(author.get("alternate_names") or [])]
                    if normal_name(name) in {normal_name(value) for value in names if isinstance(value, str)}:
                        verified_authors.append(author)
        except (httpx.HTTPError, ValueError, TypeError, AttributeError, KeyError):
            pass
    matches = []
    for author in verified_authors:
        photos = [value for value in author.get("photos") or [] if type(value) is int and value > 0]
        if photos:
            author_id = author["key"].split("/")[-1]
            matches.append({"author_id": author_id,
                            "photo_url": f"https://covers.openlibrary.org/a/id/{photos[0]}-M.jpg?default=false",
                            "source_url": f"https://openlibrary.org/authors/{author_id}",
                            "source_label": "Open Library"})
    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1 or len(verified_authors) > 1:
        return None
    return await resolve_external_portrait(name, verified_authors[0] if verified_authors else None, titles)
