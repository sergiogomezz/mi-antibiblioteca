import asyncio

import httpx

from antibiblioteca import portraits


def test_verified_official_portrait_is_available_without_open_library_photo(monkeypatch):
    async def no_request(*args, **kwargs):
        raise AssertionError('A verified official source needs no name search')

    monkeypatch.setattr(httpx.AsyncClient, 'get', no_request)
    result = asyncio.run(portraits.resolve_external_portrait('Sebastian Raschka', {}, []))
    assert result['source_label'] == 'Official website'
    assert result['source_url'] == 'https://sebastianraschka.com/about/'
    assert result['photo_url'].startswith('https://sebastianraschka.com/')


def test_wikidata_portrait_requires_matching_person_and_identity(monkeypatch):
    entity = {
        'labels': {'en': {'value': 'Test Author'}},
        'claims': {
            'P31': [{'mainsnak': {'datavalue': {'value': {'id': 'Q5'}}}}],
            'P648': [{'mainsnak': {'datavalue': {'value': 'OL123A'}}}],
            'P18': [{'mainsnak': {'datavalue': {'value': 'Portrait of Test Author.jpg'}}}],
        },
    }

    async def get(self, url, **kwargs):
        return httpx.Response(200, json={'entities': {'Q123': entity}}, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx.AsyncClient, 'get', get)

    async def check():
        async with httpx.AsyncClient() as client:
            result = await portraits.wikidata_portrait(client, 'Q123', 'Test Author', 'OL123A')
            assert result['source_label'] == 'Wikimedia Commons'
            assert result['identity_url'].endswith('/Q123')
            assert await portraits.wikidata_portrait(client, 'Q123', 'Another Person', 'OL123A') is None
            assert await portraits.wikidata_portrait(client, 'Q123', 'Test Author', 'OL999A') is None
            entity['claims']['P31'] = []
            assert await portraits.wikidata_portrait(client, 'Q123', 'Test Author', 'OL123A') is None

    asyncio.run(check())


def test_wikipedia_requires_book_evidence_and_safe_image_host(monkeypatch):
    page = {'title': 'Test Author', 'extract': 'Test Author wrote The Verified Book Title.',
            'thumbnail': {'source': 'https://upload.wikimedia.org/a/photo.jpg'}}

    async def get(self, url, **kwargs):
        return httpx.Response(200, json={'query': {'pages': [page]}}, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx.AsyncClient, 'get', get)
    assert asyncio.run(portraits.resolve_external_portrait('Test Author', {}, ['The Verified Book Title']))['source_label'] == 'Wikipedia'
    assert asyncio.run(portraits.resolve_external_portrait('Test Author', {}, ['A Different Book Title'])) is None
    page['thumbnail']['source'] = 'https://unrelated.test/photo.jpg'
    assert asyncio.run(portraits.resolve_external_portrait('Test Author', {}, ['The Verified Book Title'])) is None


def test_disambiguation_pages_are_never_used_as_portraits(monkeypatch):
    async def get(self, url, **kwargs):
        return httpx.Response(200, json={'query': {'pages': [{
            'title': 'Test Author', 'extract': 'The Verified Book Title',
            'pageprops': {'disambiguation': ''},
            'thumbnail': {'source': 'https://upload.wikimedia.org/a/photo.jpg'},
        }]}}, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx.AsyncClient, 'get', get)
    assert asyncio.run(portraits.resolve_external_portrait('Test Author', {}, ['The Verified Book Title'])) is None


def test_wikipedia_book_evidence_still_works_when_wikidata_is_unavailable(monkeypatch):
    async def get(self, url, **kwargs):
        if url.startswith('https://www.wikidata.org/'):
            raise httpx.ConnectError('offline')
        return httpx.Response(200, json={'query': {'pages': [{
            'title': 'Test Author', 'extract': 'Test Author wrote The Verified Book Title.',
            'pageprops': {'wikibase_item': 'Q123'},
            'thumbnail': {'source': 'https://upload.wikimedia.org/a/photo.jpg'},
        }]}}, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx.AsyncClient, 'get', get)
    result = asyncio.run(portraits.resolve_external_portrait('Test Author', {'key': '/authors/OL1A'}, ['The Verified Book Title']))
    assert result['source_label'] == 'Wikipedia'


def test_wikipedia_redirect_matches_only_with_book_evidence(monkeypatch):
    async def get(self, url, *, params):
        assert params['titles'] == 'Test Author'
        return httpx.Response(200, json={'query': {
            'redirects': [{'from': 'Test Author', 'to': 'Test A. Author'}],
            'pages': [{
                'title': 'Test A. Author',
                'extract': 'Test A. Author wrote The Verified Book Title.',
                'thumbnail': {'source': 'https://thumb.wikimedia.org/a/photo.jpg'},
            }],
        }}, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx.AsyncClient, 'get', get)
    assert asyncio.run(portraits.resolve_external_portrait('Test AUTHOR', {}, ['The Verified Book Title']))['source_label'] == 'Wikipedia'
    assert asyncio.run(portraits.resolve_external_portrait('Test AUTHOR', {}, ['A Different Book Title'])) is None
