import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { api, errorMessageFromBody, genericErrorMessage, networkErrorMessage } from "../src/api.ts";
import { translate } from "../src/i18n.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
function respondWith(body, init) {
  globalThis.fetch = async () => new Response(body, init);
}

test("server details pass through so Spanish API errors still translate", () => {
  const message = errorMessageFromBody(JSON.stringify({ detail: "Libro no encontrado." }));
  assert.equal(message, "Libro no encontrado.");
  assert.equal(translate("en", message), "Book not found.");
});

test("validation errors map known fields to field-specific messages", () => {
  const body = (field) => JSON.stringify({ detail: [{ loc: ["body", field], msg: "bad" }] });
  assert.equal(errorMessageFromBody(body("isbn")), "Enter a valid ISBN-10 or ISBN-13.");
  assert.equal(errorMessageFromBody(body("amazon_url")), "Paste an HTTPS Amazon product link (containing /dp/ or /gp/product/).");
  assert.equal(errorMessageFromBody(body("title")), genericErrorMessage);
  assert.equal(errorMessageFromBody(body("toString")), genericErrorMessage);
});

test("non-JSON or unexpected error bodies fall back to the generic message", () => {
  for (const body of ["", "<html>Bad Gateway</html>", "null", "[]", '{"detail": ""}', '{"detail": {"x": 1}}']) {
    assert.equal(errorMessageFromBody(body), genericErrorMessage, body);
  }
});

test("a failed fetch becomes a translated connection message", async () => {
  globalThis.fetch = async () => {
    throw new TypeError("Failed to fetch");
  };
  await assert.rejects(api("/books"), { message: networkErrorMessage });
  assert.notEqual(translate("es", networkErrorMessage), networkErrorMessage);
});

test("aborted requests keep their abort error", async () => {
  globalThis.fetch = async () => {
    throw new DOMException("aborted", "AbortError");
  };
  await assert.rejects(api("/books"), { name: "AbortError" });
});

test("error responses with HTML bodies do not leak parser errors", async () => {
  respondWith("<html>502 Bad Gateway</html>", { status: 502 });
  await assert.rejects(api("/books"), { message: genericErrorMessage });
});

test("error responses carry the server detail", async () => {
  respondWith(JSON.stringify({ detail: "Escribe un ISBN válido." }), { status: 422 });
  await assert.rejects(api("/books/1/metadata"), { message: "Escribe un ISBN válido." });
});

test("successful responses parse JSON, accept 204 and reject malformed bodies", async () => {
  respondWith(JSON.stringify([{ id: 1 }]), { status: 200 });
  assert.deepEqual(await api("/books"), [{ id: 1 }]);
  respondWith(null, { status: 204 });
  assert.equal(await api("/books/1", { method: "DELETE" }), undefined);
  respondWith("<!doctype html>", { status: 200 });
  await assert.rejects(api("/books"), { message: genericErrorMessage });
});

test("requests go to the API prefix with JSON headers", async () => {
  let call;
  globalThis.fetch = async (url, init) => {
    call = { url, init };
    return new Response("{}", { status: 200 });
  };
  await api("/books/2", { method: "PATCH", body: "{}" });
  assert.equal(call.url, "/api/books/2");
  assert.equal(call.init.method, "PATCH");
  assert.equal(call.init.headers["Content-Type"], "application/json");
});
