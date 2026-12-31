const test = require("node:test");
const assert = require("node:assert/strict");
const { probe, matcher } = require("../scripts/links.cjs");
const { readCatalog, merge } = require("../scripts/catalog.js");
const { googleBooks } = require("../scripts/metadata.cjs");
const { indexBooks, findBooks } = require("../scripts/library.js");
const { csv, exportRows, importBooks } = require("../scripts/transfers.js");
const { relatedBooks } = require("../scripts/book.js");
const { isbnError } = require("../scripts/validation.js");
const source = { name: "Fixture", url: "./books.json" };
const row = {
  url: "https://books.example.org/b",
  author: "Sample",
  title: "Systems",
  year: 2015,
  topic: "Systems",
};
test("optional ISBN validation reports format and check digit errors separately", () => {
  assert.equal(isbnError(""), undefined);
  assert.equal(isbnError("9780136108047"), undefined);
  assert.match(isbnError("ISBN"), /Invalid ISBN/);
  assert.match(isbnError("9780136108048"), /check digit/);
});

test("related books prioritize author and topic, then author, then topic", () => {
  const current = { ...row, id: "current" };
  const candidates = [
    { ...current, id: "topic", author: "Other" },
    { ...current, id: "first", topic: "Other" },
    { ...current, id: "both" },
    { ...current, id: "second", topic: "General" },
    { ...current, id: "extra", author: "Other" },
  ];
  assert.deepEqual(
    relatedBooks(current, [current, ...candidates]).map((book) => book.id),
    ["both", "first", "second", "topic"],
  );
});
test("block listed hosts, subdomains, unsafe redirects and executable links before contacting them", async () => {
  const blocked = matcher("bad.example.org");
  let calls = 0;
  const fetch = async () => {
    calls++;
    return { code: 302, location: "https://sub.bad.example.org/start" };
  };
  for (const url of [
    row.url,
    "https://bad.example.org/book",
    "https://books.example.org/file.exe",
  ])
    assert.equal(await probe({ url }, fetch, blocked), "blocked");
  assert.equal(calls, 1);
  assert.equal(blocked("notbad.example.org"), false);
});
test("direct file size and sharing page responses remain distinct across providers", async () => {
  const copy = { url: row.url };
  assert.equal(
    await probe(
      copy,
      async () => ({ code: 200, type: "text/html", size: 123 }),
      () => false,
    ),
    "page",
  );
  assert.equal(copy.size, undefined);
  assert.equal(
    await probe(
      copy,
      async () => ({ code: 200, type: "application/pdf", size: 345 }),
      () => false,
    ),
    "available",
  );
  assert.equal(copy.size, 345);
});
test("metadata fallback requires an exact ISBN", async () => {
  const fetch = async () =>
    JSON.stringify({
      items: [
        { volumeInfo: { title: "Wrong" } },
        {
          volumeInfo: {
            industryIdentifiers: [{ identifier: "9781680502718" }],
            title: "Correct",
            language: "en",
            publishedDate: "2019",
          },
        },
      ],
    });
  assert.equal((await googleBooks("9781680502718", fetch)).title, "Correct");
  assert.equal(await googleBooks("9780136108047", fetch), undefined);
});
test("match a single edition, preserve ambiguity and reject conflicting mirror checksums", () => {
  const numbered = { ...row, url: row.url + "2", isbn: "9780136108047" };
  assert.equal(merge(readCatalog([row, numbered], source)).length, 1);
  assert.equal(
    merge(
      readCatalog(
        [
          row,
          numbered,
          { ...numbered, url: row.url + "3", isbn: "9780134092669" },
        ],
        source,
      ),
    ).length,
    3,
  );
  assert.throws(() => readCatalog([{ ...row, sha256: "invalid" }], source));
  assert.throws(
    () =>
      merge(
        ["a", "b"].map(
          (x) => readCatalog([{ ...row, sha256: x.repeat(64) }], source)[0],
        ),
      ),
    /checksums/,
  );
});
test("metadata search, recent sorting and related titles", () => {
  const books = indexBooks(
    readCatalog(
      [
        row,
        {
          ...row,
          url: row.url + "2",
          title: "Newer",
          publisher: "Press",
          language: "English",
        },
      ],
      source,
    ),
  );
  books[1].addedAt = "2026-02-01";
  assert.equal(findBooks(books, { sort: "recent" })[0].title, "Newer");
  assert.deepEqual(findBooks(books, { query: "2015 English Press" }), [
    books[1],
  ]);
  assert.deepEqual(relatedBooks(books[0], books), [books[1]]);
});
test("export filters blocked links and guards spreadsheet formulas", () => {
  const books = readCatalog(
    [{ ...row, title: "=1+1", mirrors: ["https://other.example.org/book"] }],
    source,
  );
  books[0].copies[0].status = "blocked";
  const rows = exportRows(books);
  assert.equal(rows[0].url, "https://other.example.org/book");
  assert.ok(csv(rows).includes("'=1+1"));
});

test("restore current and legacy exports, counting mirror rows once", () => {
  const books = readCatalog(
    [
      { ...row, title: '=Systems, "Volume I"', mirrors: [row.url + "2"] },
      { ...row, isbn: "9780136108047", url: row.url + "3" },
    ],
    source,
  );
  books[0].summary = "First line\r\nSecond line";
  const rows = exportRows(books);
  const expected = { ids: new Set(books.map((b) => b.id)), unmatched: 0 };
  for (const type of ["json", "csv"]) {
    const encode = type === "json" ? JSON.stringify : csv;
    const text = encode(rows);
    assert.deepEqual(importBooks(text, type, books), expected);
    assert.deepEqual(importBooks(text, type, books.slice(1)), {
      ids: new Set([books[1].id]),
      unmatched: 1,
    });
    const legacy =
      type === "json"
        ? JSON.stringify(rows.map(({ id, ...rest }) => rest))
        : text
            .replace(",id\r\n", "\r\n")
            .replace(/,"(?:book|isbn)-[^"]+"/g, "");
    assert.deepEqual(importBooks("\uFEFF" + legacy, type, books), expected);
  }
});

test("reject malformed files and skip ambiguous legacy editions", () => {
  assert.throws(() => importBooks('title,author\n"broken,quote', "csv", []));
  assert.throws(() => importBooks("[{}]", "json", []));
  const books = [
    { ...row, id: "one" },
    { ...row, id: "two" },
  ];
  assert.equal(importBooks(JSON.stringify([row]), "json", books).unmatched, 1);
});
