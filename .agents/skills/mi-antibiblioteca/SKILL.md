---
name: mi-antibiblioteca
description: Mantener el contexto y desarrollar la biblioteca personal mi-antibiblioteca, su estantería, catálogo y acceso desde agentes. Usar en este repositorio o al invocar su idea; no aplicar a otras bibliotecas.
---

# Mi antibiblioteca

Trabaja desde la raíz del repositorio que contiene esta skill. Lee `AGENTS.md` y
`docs/vision.md` antes de proponer o implementar cambios. Para los lomos, consulta
además `docs/spines.md`. La visión es la fuente del estado y las decisiones;
no dupliques su contenido completo aquí.

## Mantener esta skill al día

Cuando cambien requisitos confirmados, comportamiento, arquitectura, comandos,
fuentes de datos o formas de trabajar, revisa y actualiza esta misma skill y sus
referencias antes de dar la tarea por terminada. Actualiza `docs/vision.md` con
el resultado real y el README si cambian el uso o la instalación. Sustituye las
instrucciones obsoletas; no acumules reglas contradictorias ni presentes propuestas
como decisiones aprobadas. Conserva el contexto en español.

Esta copia versionada es la fuente de la skill. Si existe una instalación personal,
usa un enlace a esta copia o sincronízala al cambiarla; no dejes dos versiones
divergentes. Los cambios de documentación/skill acompañan al código en el commit
cuando se haya solicitado commit.

## Criterios que deben conservarse

- Todo el código, identificadores, comentarios y nombres de pruebas en inglés.
  Conversación y documentación de contexto en español. Interfaz en español e
  inglés mediante `LanguageProvider` y `messages.ts`, con claves de mensaje en
  inglés, interpolación y traducción de errores del servidor. No traducir datos
  del catálogo. El selector muestra solo el idioma elegido; al pulsarlo despliega
  las opciones 🇪🇸/🇬🇧. Preferencia `antibiblioteca.locale`.
- Todos los desplegables deben usar el diseño propio compartido de `Dropdown.tsx`,
  sin menús nativos de `<select>` ni `<datalist>`. Las sugerencias de editorial usan
  `SuggestionInput` y admiten texto libre. Conservar teclado, Escape, cierre al
  pulsar fuera, selección marcada, adaptación al espacio y funcionamiento en diálogos.
  Los acabados mantienen sus muestras circulares de madera.
- Amazon: buscar siempre por título, autor e idioma, nunca por ISBN, incluso
  cuando se conoce. Mantener el enlace de producto editable.
  No deducir una edición por popularidad ni importar datos desde la página comercial.
- Open Library es el catálogo visible y predeterminado. Google Books queda
  conservado en el backend, sin selector ni consultas desde los flujos normales
  de la interfaz. No volver a mostrarlo sin indicación del usuario. Mantener su
  clave en `.env`, fuera de Git, y los registros `GB:<volume_id>` ya guardados.
  Los endpoints admiten `provider=google_books` explícito para futuras pruebas.
  Conservar la detección de duplicados por ISBN entre proveedores.
- Las consultas de páginas no deben sobrescribir correcciones manuales. ISBN y
  enlace se guardan con el botón general; consultar metadatos no escribe.

- Biblioteca personal local y autoalojable. Datos SQLite, copias y secretos fuera
  de Git. El deseo de abrir el código no autoriza publicar datos ni desplegar.
- La página principal es una estantería literal con lomos, no una cuadrícula ni
  una portada promocional. Conservar el acabado Nogal original y la textura de
  madera; el desplegable de acabados muestra muestras circulares de color.
- Lista de deseos (`#deseos`) guarda libros que aún no se tienen. Mantener
  `ownership` (`owned`/`wishlist`) separado del estado de lectura; los registros
  anteriores son `owned`. Excluir deseos de Estantería, Lista, Autores y recuentos.
  «Ya lo tengo» mueve el mismo registro a biblioteca, sin duplicarlo ni perder datos.
  La búsqueda comparte destinos; la ficha cambia colección con el guardado general.
- Estantería, Lista y Autores comparten libros y fichas. Orden predeterminado por
  apellido; nombre habitual separado de la identidad original del catálogo.
- Al recargar, espera a los datos para mostrar los recuentos y estados vacíos,
  sin textos transitorios de carga en Estantería, Lista, Deseos ni Autores.
- Normaliza las palabras en mayúsculas del nombre visible del autor, también en
  libros ya guardados. Conserva iniciales, grafías mixtas y el nombre de catálogo
  para identidad y retratos. Las preferencias manuales tienen prioridad.
- Portadas y metadatos corresponden a la edición en español o inglés elegida.
  No sustituirlos por datos generales de la obra en otro idioma.
- Al guardar títulos, normaliza la inicial y los títulos escritos enteramente
  en mayúsculas. Conserva las mayúsculas interiores ya diferenciadas, las
  siglas reconocidas y los números romanos habituales. Las grafías ambiguas se
  pueden corregir en la ficha. No hagas migraciones masivas de títulos por esta regla.
- Mostrar título y nombre completo habitual del autor en todos los lomos,
  incluidos los estrechos, con tipografías distintas. No abreviar a iniciales.
- El título de la ficha se edita al pulsar la propia cabecera. Un único botón
  «Guardar cambios» persiste título, páginas, estado, colección, estilo, ISBN y enlace juntos; no guardar
  campos automáticamente. Cerrar descarta el borrador. Conservar la edición y
  los demás datos del libro.
- Retratos: Open Library como primera fuente; sin foto, usar Wikipedia/Wikimedia
  con identidad comprobada por referencias del autor o libro, y retratos
  verificados en `portraits.py`, incluidas fichas públicas de autores, editoriales
  y festivales. Elegir un encuadre donde se reconozca el rostro en la tarjeta.
  Consultar Wikipedia con las mayúsculas normalizadas y seguir redirecciones
  con la misma verificación de identidad. Conservar fuente y crédito. No usar
  el primer resultado por nombre ni acceder a perfiles privados. La caché
  de búsquedas dura siete días para enlaces verificados y quince minutos para
  ausencias. Guarda las imágenes descargadas en SQLite por identidad de autor,
  con sus créditos, y entrega el enlace local en el perfil de cada libro.
- Los estilos editoriales y grosores son aproximaciones. No afirmar que un lomo
  es exacto ni inventar páginas, retratos, opiniones o contenido de un libro.
- Mantener eliminados los pies de página generales. Los créditos específicos
  de una imagen pueden permanecer junto a ella.
- El buscador ofrece una edición por obra y confirma idioma, filtro editorial
  e ISBN explícito. Muestra el año de edición si consta y enlaza al resto de
  ediciones desde «Datos de la edición».
- El servidor MCP local por stdio se ejecuta con
  `uv run -m antibiblioteca.mcp_server`. Comparte SQLite y las operaciones web
  de búsqueda, alta y edición. Mantener el README al día con sus herramientas
  y la configuración de clientes. Acceso remoto y voz siguen pendientes.

## Implementación y comprobaciones

Backend Python/FastAPI/SQLite con uv; frontend React/TypeScript/Vite en `web/`.
Para arrancar la app desde la raíz:

```sh
./start
```

El script compila el frontend, instala sus dependencias cuando hace falta y
arranca el backend con `uv run main.py`. Para desarrollo con Vite, consulta el README.

La aplicación local se abre en `http://127.0.0.1:8000`.
Verifica los cambios con las comprobaciones pertinentes:

```sh
uv run pytest
npm test --prefix web
npm run --prefix web build
```

Para cambios visuales, usa la skill `orca-cli` y su guía vigente para comprobar
la app en navegador, incluyendo móvil si cambia el diseño responsive. Prueba con
los datos existentes sin añadir ejemplos permanentes a la biblioteca del usuario.
Si no puedes verificar algo, describe el límite sin darlo por comprobado.
