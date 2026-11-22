import { test } from "node:test";
import assert from "node:assert/strict";
import { amazonSearchUrl } from "../src/amazon.ts";

test("Amazon searches title and author even when an ISBN is known", () => {
  const url = new URL(amazonSearchUrl({ title: "A title", author: "An author", isbn: "9780141182803", language: "eng" }));
  assert.equal(url.origin, "https://www.amazon.es");
  assert.equal(url.searchParams.get("k"), "A title An author English");
});

test("search encodes title, author and book language safely", () => {
  const url = new URL(amazonSearchUrl({ title: "Title & ?", author: "Author", language: "spa" }));
  assert.equal(url.searchParams.get("k"), "Title & ? Author español");
  assert.equal(url.searchParams.get("i"), "stripbooks");
  assert.match(new URL(amazonSearchUrl({ title: "Title", author: "Author", language: "eng" })).searchParams.get("k"), /English$/);
});
