import { test } from "node:test";
import assert from "node:assert/strict";
import { translate } from "../src/i18n.ts";
import { labels } from "../src/books.ts";
import { spineStyles } from "../src/spines.ts";

test("interface strings and API errors translate in both directions", () => {
  assert.equal(translate("en", "Wishlist"), "Wishlist");
  assert.equal(translate("es", "Wishlist"), "Lista de deseos");
  assert.equal(translate("en", "Libro no encontrado."), "Book not found.");
  assert.equal(translate("es", "Book not found."), "Libro no encontrado.");
  assert.equal(translate("en", "Official website"), "Official website");
  assert.equal(translate("es", "Official website"), "Web oficial");
});

test("interpolation preserves book titles, names and numeric values", () => {
  const title = "El hombre en busca de sentido";
  assert.equal(translate("en", "Open {title}", { title }), `Open ${title}`);
  assert.equal(translate("es", "Open {title}", { title: "Read" }), "Abrir Read");
  assert.equal(translate("en", "{count} of {total} books", { count: 2, total: 9 }), "2 of 9 books");
  assert.equal(translate("es", "{count} of {total} books", { count: 2, total: 9 }), "2 de 9 libros");
});

test("reading statuses and spine choices are localized without changing stored keys", () => {
  assert.equal(translate("es", labels.pending), "Pendiente");
  assert.equal(translate("en", labels.pending), "To read");
  assert.equal(translate("es", spineStyles.herder.label), "Herder · blanco");
  assert.equal(translate("en", spineStyles.herder.label), "Herder · white");
});
