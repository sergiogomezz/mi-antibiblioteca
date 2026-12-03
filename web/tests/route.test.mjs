import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLibraryRoute } from "../src/useLibraryRoute.ts";

test("hashes map to library sections with the shelf as default", () => {
  assert.deepEqual(parseLibraryRoute(""), { section: "shelf", author: "" });
  assert.deepEqual(parseLibraryRoute("#estanteria"), { section: "shelf", author: "" });
  assert.deepEqual(parseLibraryRoute("#lista"), { section: "list", author: "" });
  assert.deepEqual(parseLibraryRoute("#deseos"), { section: "wishlist", author: "" });
  assert.deepEqual(parseLibraryRoute("#autores"), { section: "authors", author: "" });
  assert.deepEqual(parseLibraryRoute("#unknown"), { section: "shelf", author: "" });
});

test("author routes decode the key and tolerate malformed escapes", () => {
  assert.deepEqual(parseLibraryRoute(`#autores/${encodeURIComponent("josé saramago")}`), { section: "authors", author: "josé saramago" });
  assert.deepEqual(parseLibraryRoute("#autores/%E0%A4%A"), { section: "authors", author: "" });
});
