const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { registry, readCatalog, merge } = require("../scripts/catalog.js");
const sync = require("../scripts/sync.cjs");
const sources = registry([
  { name: "One", url: "https://one.example.org/library/books.json" },
  { name: "Two", url: "https://two.example.org/books.json" },
]);
const book = {
  title: "Notes",
  author: "Example",
  isbn: "0-306-40615-2",
  file: "books/notes.pdf",
};
const second = { ...book, isbn: "9780306406157", file: "notes.epub" };

test("resolve relative paths, preserve editions and remove repeated links", () => {
  const first = readCatalog([book], sources[0]);
  const other = readCatalog(
    [second, { ...book, isbn: "9781484200773" }],
    sources[1],
  );
  const books = merge([...first, ...other, ...first]);
  assert.equal(books.length, 2);
  assert.equal(books[0].copies.length, 2);
  assert.equal(
    books[0].copies[0].url,
    "https://one.example.org/library/books/notes.pdf",
  );
  assert.equal(books[0].copies[1].format, "EPUB");
});

test("reject unsafe or malformed input", () => {
  for (const file of [
    "javascript:bad()",
    "http://insecure.example.org/a",
    "https://user:secret@other.example.org/a",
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
  assert.equal(
    (await sync([sources[1]], { cacheDir, fetch: offline }))[0].copies.length,
    1,
  );
  for (const name of fs.readdirSync(cacheDir))
    fs.unlinkSync(path.join(cacheDir, name));
  fs.rmdirSync(cacheDir);
});

const { indexBooks, findBooks } = require("../scripts/library.js");

test("copy metadata only describes its host, format, preview and link health", () => {
  const [item] = readCatalog(
    [{ ...book, preview: false, extra: "ignored" }],
    sources[0],
  );
  assert.deepEqual(item.copies[0], {
    name: "One",
    url: "https://one.example.org/library/books/notes.pdf",
    format: "PDF",
    preview: false,
    status: "unchecked",
  });
});

test("search matches one source at a time and respects saved IDs and topics", () => {
  const books = indexBooks(
    merge([
      ...readCatalog([book], sources[0]),
      ...readCatalog([second], sources[1]),
    ]),
  );
  assert.equal(findBooks(books, { query: "NOTES one PDF" }).length, 1);
  assert.equal(findBooks(books, { query: "one EPUB" }).length, 0);
  assert.equal(
    findBooks(books, { query: "two EPUB", saved: new Set([books[0].id]) })
      .length,
    1,
  );
  assert.equal(findBooks(books, { saved: new Set() }).length, 0);
  assert.equal(findBooks(books, { topic: "Graphics" }).length, 0);
});

test("community books can link to sharing pages and named mirrors", () => {
  const drive = "https://drive.google.com/file/d/FILE_ID/view?usp=sharing";
  const pdf = "https://cdn.example.org/a.pdf?version=1";
  const row = {
    title: "A",
    author: "B",
    url: drive,
    mirrors: [
      drive,
      pdf,
      { name: "Backup", url: "https://example.org/a.epub" },
    ],
  };
  const [item] = readCatalog([row], { name: "Community", url: "./books.json" });
  assert.equal(item.copies[0].url, drive);
  assert.deepEqual(
    item.copies.map((c) => [c.format, c.preview]),
    [
      ["WEB", false],
      ["PDF", true],
      ["EPUB", true],
    ],
  );
  assert.equal(item.copies[2].name, "Backup");
  assert.equal(
    readCatalog([{ ...row, format: "PDF" }], sources[0])[0].copies[0].preview,
    false,
  );
  for (const mirrors of ["bad", [null], ["javascript:bad()"], [{ file: "" }]]) {
    assert.throws(() => readCatalog([{ ...row, mirrors }], sources[0]));
  }
});

test("merge mirrors across catalogs without probing external hosts", async (t) => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "nira-mirrors-"));
  t.after(() => {
    for (const name of fs.readdirSync(cacheDir))
      fs.unlinkSync(path.join(cacheDir, name));
    fs.rmdirSync(cacheDir);
  });
  const shared = "https://cdn.example.org/example.pdf";
  const calls = [];
  const fetch = async (url, method) => {
    if (method === "HEAD") {
      calls.push(url);
      return 200;
    }
    return JSON.stringify([
      {
        ...(url.includes("one.example") ? book : second),
        mirrors: [shared, "extra.pdf"],
      },
    ]);
  };
  const result = await sync(sources, { check: true, cacheDir, fetch });
  assert.equal(result.length, 1);
  assert.equal(result[0].copies.length, 5);
  assert.equal(calls.length, 4);
  assert(!calls.includes(shared));
  assert.equal(
    result[0].copies.find((c) => c.url === shared).status,
    "unchecked",
  );
});

test("search ISBNs with spaces, hyphens and prefixes", () => {
  const books = indexBooks(readCatalog([book, second], sources[0]));
  for (const query of [
    "9780306406157",
    "978-0-306-40615-7",
    "ISBN-13: 978 0 306 40615 7",
  ]) {
    assert.deepEqual(findBooks(books, { query }), [books[1]]);
  }
  assert.deepEqual(findBooks(books, { query: "0-306-40615-2" }), [books[0]]);
});
