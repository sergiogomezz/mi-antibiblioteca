import { test } from "node:test";
import assert from "node:assert/strict";
import { moveOptionIndex, normalizeOptionText } from "../src/dropdownNavigation.ts";

test("keyboard navigation wraps and skips disabled options in either direction", () => {
  const options = [{}, { disabled: true }, {}, {}];
  assert.equal(moveOptionIndex(options, 0, 1), 2);
  assert.equal(moveOptionIndex(options, 2, -1), 0);
  assert.equal(moveOptionIndex(options, 3, 1), 0);
  assert.equal(moveOptionIndex(options, 0, -1), 3);
  assert.equal(moveOptionIndex(options, -1, 1), 0);
  assert.equal(moveOptionIndex(options, -1, -1), 3);
});

test("empty choices have no active option and text matching ignores accents and case", () => {
  assert.equal(moveOptionIndex([], -1, 1), -1);
  assert.equal(moveOptionIndex([{ disabled: true }], 0, 1), -1);
  assert.equal(normalizeOptionText("ÉBANO"), "ebano");
});
