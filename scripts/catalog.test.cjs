const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { registry, readCatalog, merge } = require("./catalog.js");
const sync = require("./sync.cjs");
const sources = registry([
  { name: "One", url: "https://one.example.org/library/books.json" },
  { name: "Two", url: "https://two.example.org/books.json" },
]);
const book = { title: "Notes", author: "Example", isbn: "0-306-40615-2", file: "books/notes.pdf" };
const second = { ...book, isbn: "9780306406157", file: "notes.epub" };

test("resolve relative paths, preserve editions and remove repeated links", () => {
  const first = readCatalog([book], sources[0]);
  const other = readCatalog([second, { ...book, isbn: "9781484200773" }], sources[1]);
  const books = merge([...first, ...other, ...first]);
  assert.equal(books.length, 2);
  assert.equal(books[0].copies.length, 2);
  assert.equal(books[0].copies[0].url, "https://one.example.org/library/books/notes.pdf");
  assert.equal(books[0].copies[1].format, "EPUB");
});

test("reject unsafe or malformed input", () => {
  for (const file of [
    "javascript:bad()",
    "http://insecure.example.org/a",
    "https://other.example.org/a",
    "//127.0.0.1/test",
    "",
  ])
    assert.throws(() => readCatalog([{ ...book, file }], sources[0]));
  assert.throws(() => registry([...sources, ...sources]));
  assert.throws(() => readCatalog([book, book], sources[0]));
  assert.throws(() => readCatalog([{ ...book, title: "" }], sources[0]));
});

test("check links, prefer live copies and survive contributor outages", async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "nira-test-"));
  const fetch = async (url, method) => {
    const one = url.includes("one.example");
    if (method === "HEAD") return one ? 404 : 200;
    return JSON.stringify([one ? book : second]);
  };
  const books = await sync(sources, { check: true, cacheDir, fetch });
  assert.deepEqual(
    books[0].copies.map((c) => c.status),
    ["available", "missing"],
  );
  const offline = async () => {
    throw new Error("offline fixture");
  };
  const saved = await sync(sources, { cacheDir, fetch: offline });
  assert.equal(saved[0].copies.length, 2);
  assert.equal((await sync([sources[1]], { cacheDir, fetch: offline }))[0].copies.length, 1);
  for (const name of fs.readdirSync(cacheDir)) fs.unlinkSync(path.join(cacheDir, name));
  fs.rmdirSync(cacheDir);
});
