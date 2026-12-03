# Mi antibiblioteca

Documento vivo del producto. Distingue decisiones confirmadas, funcionamiento
implementado y posibilidades pendientes. Mantener en español y sustituir el
contexto obsoleto al cambiar el proyecto.

## Visión y decisiones confirmadas

Una biblioteca personal a la que volver como cuando sacas un libro de la estantería:
recordar ideas, hojear apuntes, escribir a partir de lecturas y descubrir conexiones.
El usuario quiere las distintas formas de recorrerla; no reducirla a registrar
lecturas ni a una única actividad.

- Primero para uso propio. Después se valorará distribuirla para terceros.
- Open source y autoalojable: cada instalación tiene sus datos independientes.
  Publicar el código no publica la biblioteca. Licencia concreta aún sin elegir.
- La web y el agente de confianza del usuario deben acceder al mismo espacio.
  El agente debe poder consultar y mantener la biblioteca, no solo añadir libros.
  El usuario confirma que quiere acceder mediante MCP desde sus propios agentes,
  con lectura y escritura sobre la misma biblioteca que la web. El acceso local
  por MCP está implementado. El flujo de voz sigue pendiente.
- La entrada principal debe ser literalmente una estantería con baldas y lomos.
  El usuario rechazó una cuadrícula de portadas como página principal y las
  cabeceras promocionales con frases decorativas.
- La lista de libros y la sección Autores ofrecen otras formas de consultar la
  misma biblioteca. El orden predeterminado es alfabético por apellido del autor,
  con título como desempate para los libros.
- Mostrar nombres habituales de publicación, como Viktor Frankl, conservando la
  identidad original del catálogo. No eliminar segundos nombres a ciegas.
- Preferencia por ediciones en español o inglés y editoriales reconocibles.
  Añadir libros debe recuperar metadatos y portadas automáticamente.
- El buscador debe ser sencillo y evitar listar todas las versiones de cada
  obra por defecto. El proveedor y el criterio de selección siguen abiertos.
- Compartir bibliotecas y visitar las de otras personas es una aspiración futura;
  no hace falta una plataforma central multiusuario para el primer uso personal.

## Aplicación implementada

El usuario pide todo el código, identificadores, comentarios y nombres de pruebas
en inglés; conversación y documentación de contexto en español. La interfaz es
bilingüe en español e inglés.

Backend Python >=3.12 con FastAPI, httpx y SQLite; dependencias con uv.
Frontend React, TypeScript y Vite en `web/`. El comando `./start` compila el
frontend, instala sus dependencias si hace falta y arranca el backend con
`uv run main.py`. La app escucha solo en `127.0.0.1:8000` y rechaza peticiones
cuyo `Host` no sea `127.0.0.1` o `localhost`, para evitar que una web ajena lea
la biblioteca mediante DNS rebinding. Las escrituras exigen además un origen
local. El README recoge también los comandos de desarrollo.

### Idiomas de interfaz

- El selector muestra solo la bandera y el código del idioma elegido (🇪🇸 ES o
  🇬🇧 EN). Al pulsarlo abre un menú propio con Español/English, banderas y marca
  de selección. La selección inicial es español y se conserva por navegador en
  `antibiblioteca.locale`.
- `LanguageProvider`, `i18n.ts` y `messages.ts` traducen navegación, estantería,
  acabados, listas, deseos, autores, fichas, búsqueda, estados, avisos y errores.
  Las claves de mensaje están en inglés; español en el catálogo de traducciones.
- Cambia `html.lang` y el título de la página. Los títulos, nombres y metadatos de
  libros se conservan; el idioma de búsqueda de ediciones sigue siendo independiente.

### Desplegables y controles de elección

- El usuario pide menús diseñados para la app en todos los desplegables, sin el
  aspecto ni los paneles nativos del sistema. `Dropdown.tsx` comparte diseño para
  idioma, acabados, filtros, ordenación, colección, estado de lectura y estilo de lomo.
- Disparador con valor elegido y chevrón; panel con selección marcada, opciones
  con foco visual y estilos claros en fichas/oscuros en las vistas principales.
  Los acabados conservan las muestras circulares de madera.
- Sugerencias de editorial con `SuggestionInput`: mismo panel, búsqueda mientras
  se escribe y libertad para introducir otra editorial, sin lista cerrada.
  Las sugerencias incluyen editoriales de habla inglesa y de informática,
  como O’Reilly, Manning, No Starch Press y MIT Press, en ambos idiomas de búsqueda.
- Navegación con flechas, Home/End, escritura para localizar una opción y Enter;
  Escape, Tab o pulsar fuera cierran el panel. Escape cierra primero el menú y no
  la ficha. Las selecciones de la ficha se guardan automáticamente.
- Panel en la capa superior del navegador, con posición y altura adaptadas al
  espacio, también dentro de diálogos con desplazamiento y en móvil. Roles ARIA
  de combobox/listbox y opción activa para lectores de pantalla.

### Biblioteca y catálogo

- Buscar por título, autor o ISBN en Open Library. Español por defecto; opción
  de inglés y filtro de editorial. El usuario ha probado Google Books y prefiere
  Open Library: Google queda oculto y sin uso en los flujos normales de la app.
- La integración Google y su clave local se conservan por si se retoma. No se
  elimina ningún registro `GB:<volume_id>` ya guardado ni sus portadas o fechas.
  Los endpoints de búsqueda y metadatos mantienen `provider=google_books` como
  opción explícita de backend, sin selector en la interfaz.
- La búsqueda normal muestra una edición por obra con idioma confirmado y
  editorial coincidente si se ha filtrado. Muestra el año de la edición si
  consta. La ficha conserva el año de primera publicación como dato de la obra.
  «Datos de la edición» muestra el ISBN disponible y enlaza a la edición y al
  resto de ediciones en Open Library. Buscar por ISBN comprueba coincidencia
  exacta de la edición, incluidos ISBN-10 equivalentes.
- Añadir libros, evitar duplicados por identificador de edición o ISBN entre catálogos, cambiar estado
  (pendiente/leyendo/leído) y quitar libros con confirmación.
- El usuario pide ortografía de frase para los títulos al guardarlos, con la
  inicial, los nombres propios y las siglas en mayúscula. Al añadir o enviar un
  título desde la ficha, el servidor corrige la inicial y pasa a estilo de frase
  los títulos enteramente en mayúsculas, conservando siglas reconocidas y números
  romanos habituales. En títulos con mayúsculas y minúsculas mezcladas, conserva
  la grafía interior para respetar nombres propios. La ficha permite corregir
  casos ambiguos. Los títulos guardados se normalizan al volver a guardar la ficha.
- Los libros y sus datos sobreviven al cierre de la aplicación. La biblioteca,
  cachés y preferencias de autores están en `data/library.sqlite3`, fuera de Git.
  Las migraciones conservan los datos existentes. Las copias locales quedan
  igualmente excluidas de Git.

### Acceso desde agentes

- Servidor MCP local por stdio con el SDK oficial de Python. Se inicia con
  `uv run -m antibiblioteca.mcp_server` y abre el mismo SQLite que la web.
- `list_books` consulta la colección por título, autor, editorial o ISBN, con
  filtros de colección y lectura. `get_book` devuelve una ficha completa.
  `search_catalog` comparte la búsqueda web. `add_book`, `update_book`,
  `remove_book` (destructiva) y `set_author_name` reutilizan modelos,
  validaciones y operaciones de la API, de modo que el agente puede consultar y
  mantener la biblioteca. Se utiliza el ID guardado al leer, editar, mover o
  eliminar un libro. Los errores de la API llegan como mensajes limpios.
- SQLite usa modo WAL y cada operación cierra su conexión, para que la web y el
  servidor MCP puedan usar la base a la vez sin bloquearse en lecturas.
- La web puede estar cerrada durante el uso por MCP. La configuración de
  clientes locales está en el README. Quedan pendientes clientes remotos,
  permisos específicos por agente y voz.

### Lista de deseos

- Sección independiente `#deseos` para libros que se quieren leer pero todavía no
  se tienen. Poseer un libro y su estado de lectura son datos distintos:
  `ownership` es `owned` o `wishlist`; pendiente/leyendo/leído se conserva aparte.
- Los registros anteriores se migran a `owned`, sin convertir pendientes en deseos.
  Estantería, Lista, Autores y sus recuentos muestran solo los libros que se tienen.
- Se añaden desde el mismo buscador, con destino «Lista de deseos»; al abrirlo
  desde esa sección, ese destino ya está seleccionado. La edición no se duplica
  si ya está guardada. Un deseo existente puede pasar a biblioteca desde la búsqueda.
- La sección muestra portadas, autor, editorial, idioma y acceso a Amazon; permite
  buscar por título/autor/editorial y abrir la ficha compartida. Orden por apellido.
- «Ya lo tengo» pasa el libro a biblioteca conservando su ID, estado de lectura,
  correcciones, ISBN, páginas y enlaces. La ficha permite cambiar «Colección» con
  guardado automático y quitar el deseo con confirmación. Los deseos persisten en SQLite.
- Comprobada la vista vacía con la biblioteca real y el flujo de traspaso sobre una
  copia temporal de prueba, sin dejar libros de ejemplo ni modificar su posesión real.

### Enlaces y metadatos por ISBN

- Cada ficha ofrece «Buscar en Amazon» en Amazon.es: siempre por título, autor
  e idioma como términos de búsqueda, nunca por ISBN aunque esté guardado. Es una búsqueda,
  no una edición verificada ni una garantía de filtrado de idioma de Amazon.
- «Editar ISBN y enlace» permite corregir el ISBN y guardar un enlace HTTPS a un
  producto Amazon. Se valida el ISBN, se normaliza a ISBN-13 y se eliminan los
  parámetros de seguimiento del enlace. Ambos se guardan automáticamente.
  Un ISBN que ya pertenece a otro libro guardado se rechaza, igual que al añadir.
- Al añadir desde la app, se recuperan ISBN y páginas de la edición Open Library.
  No se consulta Google Books. Nunca se sustituyen páginas aportadas explícitamente.
- «Buscar datos de la edición» muestra la fuente y completa el ISBN y las páginas
  si faltan. La ficha guarda las incorporaciones automáticamente y conserva los
  datos existentes, incluidas las páginas corregidas a mano.
- La integración Google conservada exige ISBN coincidente e idioma español/inglés compatible; se
  descartan ebooks identificados y recuentos contradictorios. No se utiliza el
  producto más popular para inferir la edición, ni se extraen datos de Amazon.
- La clave `GOOGLE_BOOKS_API_KEY` queda configurada en el `.env` local (fuera de
  Git). `uv run main.py` carga ese archivo, con prioridad del entorno. La prueba
  con clave funcionó, pero mezclaba resúmenes y otros títulos, y el usuario ha
  decidido ocultar Google. Las consultas normales de búsqueda y metadatos usan
  Open Library y no consumen cuota Google.
- La Creators API de Amazon no está integrada ni configurada; las páginas se
  obtienen de Google Books/Open Library, no del enlace comercial.

### Estantería y apariencia

- Baldas con libros de lomo interactivos; pulsarlos abre la ficha con portada,
  editorial, estado, páginas y selección de estilo de lomo. Pulsar el título en
  la cabecera permite editarlo ahí mismo. Título, páginas, estado, colección, estilo,
  ISBN y enlace se guardan tras una pausa breve. Cerrar la ficha guarda los cambios
  pendientes. Si falla el guardado, la ficha queda abierta y muestra el error.
  Los cambios persisten y se reflejan en Estantería, Lista y Autores, conservando
  la edición y el resto de datos.
- Los lomos muestran título y nombre completo habitual del autor, también en los
  estrechos, en el mismo sentido de lectura y con tipografías distintas. El usuario
  ha descartado las iniciales tras verlas; no abreviar el nombre en los lomos.
- Ancho por páginas: `6 + 0,06 × páginas` px, limitado a 12–110 px por legibilidad.
  Si no se conoce, 24 px provisionales. Al añadir, se consultan páginas de la
  edición; la ficha permite corregirlas o borrarlas. No inventar el dato.
- El catálogo de estilos incluye sellos en español e inglés. Referencias y
  límites en `docs/spines.md`.
- En modo automático se priorizan los ISBN documentados para ediciones como
  *Klara y el Sol* (Compactos) y después se reconoce el sello por su nombre.
  Un grupo editorial por sí solo no identifica una colección. La selección
  manual tiene prioridad y se guarda como `spine_style`; null restaura el automático.
- Los lomos son aproximaciones, no fotografías verificadas del ejemplar. Alturas
  y algunos colores siguen siendo ilustrativos.
- Acabados: Nogal (el marrón oscuro original, preferido y predeterminado), Cerezo,
  Roble natural, Fresno blanco y Ébano. Veta SVG local irregular con poros/nudo
  sutil y distinta orientación para marco y baldas. Conservar sensación de madera.
- Desplegable junto al título: muestra circular de madera tanto en el botón como
  en cada opción, marca de selección y navegación por teclado/cierre con Escape
  o al pulsar fuera. Elección guardada por navegador en `antibiblioteca.shelf-finish`.
- Favicon: libro con monograma UE manuscrito original, homenaje a Umberto Eco;
  no se presenta como su firma auténtica.
- Sin pie general de página: se eliminaron mensajes de ayuda y enlace general a
  Open Library del footer. El crédito específico del retrato permanece en la ficha.

### Lista y Autores

- `#lista`: Tabla, Portadas y Compacta. Búsqueda por título/autor/editorial sin
  distinguir tildes, filtro de estado y orden por apellido (predeterminado), título,
  últimos añadidos o páginas, dejando páginas desconocidas al final.
- La vista se conserva por navegador en `antibiblioteca.list-view`. Los filtros
  no alteran datos; hay estados vacíos y limpieza de filtros.
- `#autores`: tarjeta por autor con nombre, retrato o iniciales y cantidad de libros.
  Página individual con pestaña Libros y apertura de sus fichas existentes.
- Coautores estructurados en `authors_json`; cada uno recibe el libro. Los registros
  antiguos conservan el campo completo sin separar comas que pueden formar parte
  de un apellido catalogado. No se inventan equivalencias biográficas.
- `author_profiles` separa nombre original, nombre visible y clave de ordenación.
  El usuario pidió corregir nombres con palabras enteras en mayúsculas, como
  Santiago BILIKIS. El nombre visible aplica la regla a búsquedas y libros
  guardados, conservando iniciales, grafías mixtas y la identidad del catálogo.
  La equivalencia Viktor Emil Frankl → Viktor Frankl es explícita, confirmada por
  el usuario y [el crédito de Herder](https://herdereditorial.com/el-hombre-en-busca-de-sentido-9788425451096).
- «Nombre y ordenación» en la ficha permite guardar correcciones en
  `author_preferences`. Se aplican también a búsquedas y futuros libros. Sin clave
  explícita se sugiere apellido con partículas y algunos compuestos conocidos;
  puede requerir corrección. Identidad, enlaces existentes y retratos se conservan.
- Retratos: referencias de autores de la edición/obra en Open Library, comprobando
  nombre o alias. Sin foto o sin conexión a esa fuente, se prueban otras fuentes:
  Wikidata enlazado al autor, Wikipedia con mayúsculas normalizadas y
  redirecciones solo con vínculo de catálogo o referencia al libro, y retratos
  verificados de páginas públicas.
- Raschka usa el retrato identificado en [su página oficial](https://sebastianraschka.com/about/).
  Para Frankl, Dostoievski y Bilinkis hay retratos verificados en Commons,
  con sus créditos junto a la foto. Para Sigman se usa el primer plano de Elvira
  Megías en la [ficha del festival Ja!](https://jafestival.com/en/participant/mariano-sigman/).
  Cada ficha enlaza a la fuente de la imagen.
- No se usa el primer resultado de una búsqueda por nombre ni se entra en perfiles
  privados de LinkedIn. Sin coincidencia clara o imagen disponible, iniciales.
- Se pueden probar hasta tres libros vinculados. Las peticiones a Open Library
  se espacian. La caché versionada de búsquedas dura siete días para enlaces
  verificados y quince minutos para ausencias.
- Al consultar un retrato verificado, se descarga una copia en SQLite por
  identidad de autor, compartida por sus libros. Los enlaces verificados
  anteriores se aprovechan para rellenar la copia local en la primera consulta.
  `/api/books` incluye el enlace a la imagen local, de modo que la tarjeta puede
  cargarla sin una consulta de retrato adicional ni conexión a su fuente. El
  navegador puede reutilizar la copia de una imagen idéntica entre recargas.
  Los créditos y el enlace de la fuente se conservan. Si falla la descarga, se
  puede usar el enlace remoto y reintentar más tarde.
- Rutas hash para enlaces directos, recarga y navegación atrás/adelante.
- La recarga de Estantería, Lista, Deseos y Autores espera en silencio. Los
  recuentos y estados vacíos aparecen cuando se completa la consulta inicial.

## Confianza y fuentes

Distinguir contenido del autor, apuntes personales, citas y propuestas de IA.
La IA no debe asumir que conoce cualquier libro ni inventar opiniones del usuario.
Un resumen del libro y uno de las notas son contenidos diferentes y necesitan
identificar su base. No se requieren libros completos en PDF para esta experiencia.
Las condiciones concretas de textos, portadas y proveedores no se han revisado
legalmente; no presentar su uso como una autorización general.

Fuentes integradas:

- [Búsqueda de Open Library](https://openlibrary.org/dev/docs/api/search).
- [Ediciones y obras](https://openlibrary.org/dev/docs/api/books).
- [Autores](https://openlibrary.org/dev/docs/api/authors).
- [Portadas y retratos](https://openlibrary.org/dev/docs/api/covers).
- [Google Books: búsqueda por ISBN](https://developers.google.com/books/docs/v1/using) y
  [metadatos de volumen](https://developers.google.com/books/docs/v1/reference/volumes).

Open Library es el catálogo en uso. Google Books se conserva como integración
no expuesta en la interfaz, disponible mediante parámetros explícitos del backend. La IA para nombres podría sugerir equivalencias verificables; no está implementada y no debe
sustituir identidades automáticamente por conjeturas.

## Pendiente, sin cerrar ni implementar

### Investigación de alternativas para el catálogo

El usuario ha pedido investigar otra forma de obtener y presentar los datos de
los libros, incluida la posibilidad de extracción web o acceso mediante un
acuerdo. La búsqueda actual presenta ediciones, pero les asigna el año de primera
publicación de la obra y consulta las páginas al añadir el libro.

- Prueba puntual con Herder: la ficha HTML del ISBN `9788425451096` ofrece 216
  páginas. El catálogo editorial lo identifica como tapa dura. La ficha pública
  de Anagrama para `9788433910868` indica 622 páginas, pero devolvió HTTP 403 a la
  consulta directa desde Python.
- La [BNE](https://www.bne.es/es/perfiles/bibliotecarios/suministro-registros)
  ofrece registros CC0. La prueba por ISBN en su API SRU devolvió 214 y 609
  páginas para esos mismos ISBN, respectivamente (el segundo como ISBN-10).
  Para `9788425432026` devolvió tres registros, dos electrónicos y uno impreso.
  Comparar ISBN y soporte antes de usar un registro y conservar la procedencia
  cuando los campos discrepen.
- [DILVE](https://web.dilve.es/dilve/dilve-para-desarrolladores-y-empresas-de-software/)
  ofrece extracciones por HTTP y formatos ONIX. Las condiciones para desarrolladores
  se consultan con la FGEE. Queda por verificar el acceso para este proyecto y
  el alcance de la reutilización de datos y cubiertas.
- [WebMCP](https://developer.chrome.com/docs/ai/webmcp) expone herramientas
  declaradas por cada sitio a través del navegador. No se ha identificado una
  integración de catálogo aprovechable en las fuentes probadas.
- [Amazon Creators API](https://affiliate-program.amazon.com/creatorsapi/docs/)
  permite consultar Amazon.es con acceso de afiliado. Amazon documenta un
  requisito de 10 ventas válidas en 30 días y una licencia ligada al programa.
  Como fuente para una biblioteca personal, encaja peor que un catálogo
  bibliográfico. Amazon sigue disponible como enlace comercial en la ficha.

### Otras líneas pendientes

- Notas, opiniones, citas y reflexiones por libro; posible historial de relecturas.
- Próximas lecturas con orden propio y espacio de recomendaciones.
- Acceso MCP remoto y flujo de voz. Queda por concretar la autenticación y los
  clientes remotos. La voz podría transcribirse en el asistente.
- Resúmenes fiables, búsqueda por significado y conexiones entre lecturas.
- Privacidad/publicación selectiva y exportación.
  Son propuestas discutidas, no requisitos cerrados.
- Alojamiento, autenticación, compartir bibliotecas y licencia open source concreta.
- PostgreSQL/Docker si un despliegue posterior los necesita; no son requisitos
  del uso personal inicial.

## Mantenimiento y verificación

La skill versionada vive en `.agents/skills/mi-antibiblioteca/SKILL.md`; la instalación
personal enlaza a esa copia. El usuario pidió que las propias skills se actualicen
cuando cambie el proyecto, junto con visión y documentación, sin versiones divergentes.

Comprobaciones: `uv run pytest`, `npm test --prefix web` y
`npm run --prefix web build`. Una prueba Python comprueba que los estilos de
lomo de `web/src/spines.ts` coinciden con `SpineStyle` del backend; al añadir un
estilo hay que declararlo en ambos. Otra prueba exige que cada clave literal de
`t()` exista en `messages.ts`. GitHub Actions ejecuta las tres comprobaciones en
cada push y pull request. Última comprobación funcional: 94 pruebas Python y
31 de frontend, build correcto. La división del frontend en módulos se comprobó
con capturas idénticas de las vistas principales; búsqueda, diálogos y
autoguardado no se han revisado en navegador tras ese cambio.

Organización del código: la búsqueda en Open Library vive en `catalog.py`
(`search_open_library`); la ruta `/api/search` de `app.py` traduce errores y
aplica las preferencias de autor. En el frontend, `main.tsx` compone las vistas
y conserva el estado compartido; `api.ts` (errores de red traducidos),
`Bookshelf.tsx`, `AuthorsView.tsx`, `AuthorPortrait.tsx`, `SearchDialog.tsx` y
`useLibraryRoute.ts` contienen el resto. Auditoría npm: aviso conocido en `picomatch` de herramientas de
Vite, documentado en README; auditoría de producción sin avisos en la revisión previa.

El usuario autorizó versionar la implementación y la documentación y subirlas a
`main`. Mantener los datos personales fuera del repositorio; consultar Git para
comprobar el estado de sincronización.

## Referentes investigados

Búsqueda exploratoria, sin pruebas exhaustivas de los productos:
[Jelu](https://github.com/bayang/jelu),
[BookWyrm](https://github.com/bookwyrm-social/bookwyrm),
[BookLore](https://github.com/booklore-app/booklore) y
[co-reading-mcp](https://github.com/idleprocesscc/co-reading-mcp).
Existen piezas similares e integraciones MCP. La combinación de estantería visual,
memoria de lectura y acceso desde agentes es una hipótesis de identidad propia,
no una afirmación de exclusividad ni de demanda validada.
