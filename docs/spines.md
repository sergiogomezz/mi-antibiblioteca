# Diseños de lomo

El catálogo está en `web/src/spines.ts` y su composición visual en `web/src/style.css`.
Son aproximaciones inspiradas en las líneas editoriales, no reproducciones
verificadas del ejemplar del usuario. No se incluyen fotografías ni logotipos ajenos.

## Referencias visuales

- [Compactos, Anagrama](https://www.anagrama-ed.es/coleccion/compactos):
  [fotografía oficial de los lomos](https://cms.anagrama-ed.es/uploads/media/colecciones/0001/30/thumb_29088_colecciones_big.jpeg).
  Colores variados y recuadro oscuro para el texto. El color individual aún es
  ilustrativo; no se deduce automáticamente de la portada.
- [Colecciones de Anagrama](https://www.anagrama-ed.es/colecciones): el estilo
  crema es una aproximación de familia; no identifica una colección por sí solo.
- [Penguin Classics](https://www.penguin.co.uk/about/publishing-houses/penguin-press/penguin-classics):
  línea de lomos negros; se ofrece también una interpretación del clásico naranja.
- [Alianza](https://www.alianzaeditorial.es/ver-todas-colecciones/) y
  [Acantilado](https://www.acantilado.es/catalogo/): estilos de familia simplificados.
- Herder: se consultó la portada de la edición guardada
  [OL26482265M](https://openlibrary.org/books/OL26482265M), verde con zona blanca,
  y se ofrece además una variante blanca con texto azul. El lomo no está fotografiado.
- [Klara y el Sol](https://www.anagrama-ed.es/libro/compactos/klara-y-el-sol/9788433947666/CM_859):
  Anagrama confirma que el ISBN 9788433947666 pertenece a Compactos.
- [Pensad en Flebas](https://www.casadellibro.com/libro-pensad-en-flebas/9788498002997/1122614)
  y [El viejo y el mar](https://www.casadellibro.com/libro-el-viejo-y-el-mar/9788432033568/285669):
  sus ISBN permiten reconocer La Factoría de Ideas y Planeta cuando falta el
  sello o el catálogo trae una errata.
- Los estilos de Alfaguara, Debolsillo, Debate, Literatura Random House, Planeta,
  Emecé, Ediciones B, La Factoría de Ideas, O’Reilly, Manning y Orbit usan
  composiciones propias con diferencias de altura, bandas, contraste y tipografía.
  Se consultaron las fichas de [Manning](https://www.manning.com/books/build-a-large-language-model-from-scratch),
  [O’Reilly](https://www.oreilly.com/library/view/ai-engineering/9781098166298/) y
  [Orbit](https://www.hachettebookgroup.com/titles/ann-leckie/ancillary-justice/9780316565172/)
  como referencia de familia, sin atribuirles el aspecto exacto de los lomos.

## Selección

1. Una elección manual `spine_style` prevalece sobre la automática.
2. El automático aplica primero las coincidencias documentadas por ISBN y
   después normaliza la editorial para reconocer el sello.
3. No equipara un grupo editorial con una colección (PRH no implica Classics).
4. Si no reconoce el sello, usa un lomo neutro.

El selector cambia la representación visual; no cambia la editorial ni la edición
catalogada. Una elección nula restablece el automático. Los libros antiguos se
migran conservando sus datos.

La anchura conserva la fórmula basada en páginas. Las alturas son ilustrativas
por familia; aún no se usan las dimensiones físicas del ejemplar.

## Autor y título

Todos los grosores muestran autor y título en sentido longitudinal, con el autor
antes del título y el sello al pie. El autor muestra el nombre completo habitual,
igual que en la ficha y la etiqueta accesible, sin abreviarlo a iniciales. Se usan
los nombres visibles de los perfiles cuando existen, conservando la identidad
del catálogo.

El autor usa Georgia frente a los títulos de palo seco; en Anagrama crema,
Acantilado y los Penguin, con títulos serif, usa Arial. El cuerpo del autor se
ajusta al espacio disponible. Es una composición editorial aproximada, no una
transcripción tipográfica verificada de cada edición.
