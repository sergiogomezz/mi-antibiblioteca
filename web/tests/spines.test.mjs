import { test } from "node:test";
import assert from "node:assert/strict";
import { automaticSpine, binding } from "../src/spines.ts";
const book = { source_id: "OL1M", number_of_pages: 200 };
test("publisher aliases select families without guessing conglomerate collections", () => {
  assert.equal(
    automaticSpine({ ...book, publisher: "EDITORIAL HERDER, S.A." }),
    "herder",
  );
  assert.equal(
    automaticSpine({ ...book, publisher: "Editorial Anagrama – Compactos" }),
    "anagrama-compactos",
  );
  assert.equal(
    automaticSpine({ ...book, publisher: "Penguin Classics" }),
    "penguin-classics",
  );
  assert.equal(
    automaticSpine({ ...book, publisher: "Penguin Random House" }),
    "neutral",
  );
  assert.equal(automaticSpine({ ...book, publisher: null }), "neutral");
  assert.equal(automaticSpine({ ...book, publisher: "O’Reilly Media" }), "oreilly");
  assert.equal(automaticSpine({ ...book, publisher: "Random House Mondadori (Debate)" }), "debate");
  assert.equal(automaticSpine({ ...book, publisher: "Anagrama", isbn: "9788433947666" }), "anagrama-compactos");
  assert.equal(automaticSpine({ ...book, isbn: "9788498002997" }), "factoria");
});
test("a manual collection overrides the family without changing page thickness", () => {
  const auto = binding({ ...book, publisher: "Anagrama" });
  const manual = binding({
    ...book,
    publisher: "Anagrama",
    isbn: "9788433947666",
    spine_style: "oreilly",
  });
  assert.equal(auto.width, manual.width);
  assert.equal(manual.style, "oreilly");
  assert.ok(binding({ ...book, number_of_pages: 600 }).width > auto.width);
  assert.equal(binding({ ...book, number_of_pages: null }).width, 24);
});
