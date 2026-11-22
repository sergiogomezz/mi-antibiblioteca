"""Page counts come from the selected edition, never the work average."""

from antibiblioteca.metadata import open_library_metadata


async def edition_pages(source_id: str) -> int | None:
    return (await open_library_metadata(source_id)).get("number_of_pages")
