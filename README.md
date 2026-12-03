# Mi antibiblioteca

Tu biblioteca personal, en tu ordenador. Primera versión local: busca libros por
título, autor o ISBN, añádelos con su portada y organiza tus lecturas.

## Arrancar

Necesitas [uv](https://docs.astral.sh/uv/), Python 3.12 o superior y Node.js 22.12+
(recomendado: una versión LTS compatible con Vite).

Desde la raíz del repositorio:

```sh
./start
```

El comando instala las dependencias cuando hace falta y compila el frontend.

Abre **http://127.0.0.1:8000**. Para detener la app, pulsa Ctrl+C.
El servidor escucha únicamente en tu ordenador y solo atiende peticiones dirigidas
a `127.0.0.1` o `localhost`. Esta versión no incluye login
ni está preparada para exponerse directamente a Internet.

## Qué puedes hacer

- Usar la interfaz en español o inglés. El selector muestra la bandera del idioma
  elegido y abre las opciones al pulsarlo. La elección se conserva en el navegador
  y no cambia los títulos ni el idioma de los libros.
- Usar desplegables propios en todos los filtros y fichas, con navegación por
  teclado, marca de selección y cierre con Escape o al pulsar fuera. Las sugerencias
  de editorial permiten también escribir un nombre libre.
- Buscar en Open Library y añadir la edición elegida con portada, autor,
  editorial, ISBN y páginas disponibles.
- Marcar un libro como pendiente, leyendo o leído y filtrar la biblioteca.
- Guardar en **Lista de deseos** libros que quieres leer y aún no tienes, desde
  el mismo buscador. Tienen ficha y enlace a Amazon; quedan fuera de la estantería.
  Al conseguirlos, pulsa **Ya lo tengo** para pasarlos a tu biblioteca sin perder
  datos ni duplicarlos. También puedes cambiar la colección desde la ficha.
- Quitar libros; la misma edición no se añade dos veces.
- Conservar la biblioteca al cerrar y volver a abrir la aplicación.
- Consultar Lista con vistas de tabla, portadas o lista compacta; buscar por
  título/autor/editorial, filtrar por estado y ordenar los libros.
- Ordenar por apellido del autor por defecto. En la ficha del autor, «Nombre y
  ordenación» permite corregir su nombre habitual y la clave de apellido, conservando
  la identificación original del catálogo.
- Ver los nombres de autor con las mayúsculas ajustadas. Por ejemplo, Santiago
  BILIKIS se muestra como Santiago Bilikis, también en los libros ya guardados.
- Explorar Autores: una tarjeta por autor y una pestaña Libros con los ejemplares
  que tienes guardados; desde ella puedes abrir y editar sus fichas.
- Ver retratos de Open Library y, cuando falten, de Wikipedia/Wikimedia o páginas
  verificadas de autores, editoriales y festivales, con la fuente en la ficha del autor.
  La app guarda una copia local por autor para usarla al volver a abrir la biblioteca.
  Si no hay una foto fiable, se muestran sus iniciales y se reintenta al consultar
  el retrato pasados quince minutos.
- Ver título y autor en los lomos, con tipografías distintas y el nombre
  completo del autor. Pulsar el título de la ficha para editarlo en la cabecera;
  Título, páginas, estado, colección, estilo, ISBN y enlace de Amazon se guardan
  automáticamente. Al cerrar, la ficha guarda los cambios pendientes.
- Ver estilos de lomo aproximados según el sello o el ISBN documentado.
  El selector de la ficha permite elegir un estilo manual o restaurar el automático.
- Al añadir un libro o guardar el título, se corrige la inicial y se normalizan
  los títulos escritos enteramente en mayúsculas, conservando las siglas
  reconocidas y los números romanos habituales. Las mayúsculas interiores se
  conservan cuando el título ya combina mayúsculas y minúsculas.
- Ver lomos cuyo grosor depende de las páginas de la edición. Se recuperan al
  añadir el libro y puedes corregirlas desde su ficha. Si no hay dato disponible,
  el grosor es provisional. Es una aproximación visual, no una medida del papel.
- Abrir Amazon desde cada ficha, buscando siempre por título, autor e idioma.
  Puedes guardar el enlace de la edición correcta en «Editar ISBN y enlace».
- Recuperar datos de la edición desde Open Library. Completa las páginas vacías
  sin sustituir correcciones manuales. Los datos incorporados se guardan automáticamente.

Open Library es el catálogo que utiliza la app, con ediciones en español por
defecto, opción de inglés y filtro de editorial. La búsqueda muestra una edición
por obra en el idioma elegido y, cuando consta, su año de edición. «Datos de la
edición» muestra el ISBN y enlaza al catálogo para consultar otras ediciones.
Buscar por ISBN exige que el identificador coincida con la edición devuelta.
Las ediciones con el mismo ISBN no se duplican entre catálogos.
Buscar y cargar portadas requiere Internet; consultar los datos ya guardados no.

## Usar la biblioteca desde un agente mediante MCP

Tras ejecutar `uv sync`, añade un servidor local **stdio** en tu cliente MCP.
Usa la ruta de `uv` que devuelve `command -v uv` y la ruta absoluta del repositorio.
Ejemplo para clientes con configuración `mcpServers`:

```json
{
  "mcpServers": {
    "mi-antibiblioteca": {
      "command": "/ruta/a/uv",
      "args": ["--directory", "/ruta/a/mi-antibiblioteca", "run", "-m", "antibiblioteca.mcp_server"]
    }
  }
}
```

El cliente inicia el proceso local y usa el mismo SQLite que la web, aunque la
web esté cerrada. Si configuraste `ANTIBIBLIOTECA_DB` en la web, configura esa
misma ruta absoluta en el entorno del servidor MCP. Recarga la web para ver
los cambios hechos desde un agente.

- `list_books` busca entre los libros guardados por título, autor, editorial
  o ISBN, sin distinguir acentos, con filtros de colección y estado de lectura
  y paginación.
- `get_book` devuelve la ficha completa de un libro guardado por su ID numérico.
- `search_catalog` busca en Open Library y devuelve los datos de cada edición
  sugerida.
- `add_book` recibe una edición de la búsqueda y la guarda en biblioteca
  (`owned`) o deseos (`wishlist`).
- `update_book` modifica solo los campos enviados. Usa el ID numérico del libro
  guardado para cambiar el estado, moverlo de colección o corregir sus datos.
- `remove_book` elimina definitivamente un libro o deseo por su ID y devuelve
  la ficha eliminada. Está marcada como destructiva para que el cliente pida
  confirmación.
- `set_author_name` fija cómo se muestra y ordena un autor de un libro guardado;
  el cambio se aplica a toda la biblioteca.

Los errores llegan al agente como mensajes de la aplicación (en español), sin
códigos HTTP.

## Google Books (conservado, oculto en la app)

La integración se mantiene para futuras pruebas, pero no aparece en la interfaz
ni se usa en las búsquedas o consultas de metadatos normales. Los endpoints
`/api/search` y `/api/books/{id}/metadata` aceptan `provider=google_books`
explícitamente. Los libros Google ya guardados conservan sus datos y portadas.

Para configurar Google Books si se retoma:

1. En [Google Cloud](https://console.cloud.google.com/), crea o elige un proyecto
   y activa [Books API](https://console.cloud.google.com/apis/library/books.googleapis.com).
2. En [Credenciales](https://console.cloud.google.com/apis/credentials), crea una
   clave de API para Books API.
3. Copia `.env.example` a `.env` si aún no existe y escribe allí
   `GOOGLE_BOOKS_API_KEY=tu_clave`. No compartas ni versiones ese archivo.
4. Reinicia con `./start`, que carga `.env` automáticamente. Una variable
   ya definida en el entorno tiene prioridad sobre el archivo.

La clave se usa solo en el servidor; no se envía al navegador ni se guarda en la
biblioteca. Consulta la [guía oficial](https://developers.google.com/books/docs/v1/using).

Sin clave, las consultas explícitas de Google pueden responder con límite de cuota
(429). Su configuración no afecta al uso normal de Open Library. Amazon no
requiere API para abrir enlaces; no se utiliza su API comercial ni se extraen
metadatos de sus páginas.

## Tus datos

La base SQLite se crea en `data/library.sqlite3`, fuera de Git. Cada instalación
tiene su propia biblioteca. Para hacer una copia, detén la aplicación y los
clientes MCP y copia la carpeta `data/` completa (incluidos los archivos
`-wal` y `-shm` si existen). No publiques esa carpeta al compartir el código.
Puedes cambiar la ruta con la variable `ANTIBIBLIOTECA_DB`.

## Desarrollo

Arranca el backend con `uv run main.py` y, en otra terminal:

```sh
npm run --prefix web dev
```

Abre la URL de Vite, normalmente http://127.0.0.1:5173. Sus llamadas `/api`
se redirigen al backend local. La API se documenta en http://127.0.0.1:8000/docs.
Después de cambiar el frontend, vuelve a ejecutar el build para verlo en el puerto 8000.

```sh
uv run pytest
npm test --prefix web
npm run --prefix web build
```

GitHub Actions (`.github/workflows/ci.yml`) ejecuta las mismas comprobaciones en
cada push y pull request.

Backend: FastAPI y SQLite. Frontend: React, TypeScript y Vite.
Los datos y portadas proceden de [Open Library](https://openlibrary.org).
La integración Google Books se conserva oculta para posibles pruebas futuras.

Estado de dependencias: la auditoría de producción no detecta vulnerabilidades.
La auditoría completa señala un aviso de ReDoS en `picomatch`, dependencia de las
herramientas de desarrollo de Vite, incluso con las versiones más recientes
consultadas. Revisar su actualización antes de distribuir el proyecto.

## Contexto para agentes

Lee [AGENTS.md](AGENTS.md) y la [skill del proyecto](.agents/skills/mi-antibiblioteca/SKILL.md).
La skill y [la visión](docs/vision.md) se mantienen con los cambios del proyecto.

## Próximos pasos

Notas y opiniones por libro y evolución de la estantería.
Los resúmenes, recomendaciones y funciones de compartir siguen en definición.
La intención es publicar el proyecto como open source; la licencia está pendiente
de elegir. Consulta [la visión del proyecto](docs/vision.md).
