const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readCatalog, merge } = require("../scripts/catalog.js");
const { indexBooks, searchIndex, findBooks } = require("../scripts/library.js");
const { enrich, cacheCovers } = require("../scripts/metadata.cjs");
const sync = require("../scripts/sync.cjs");
const history = require("../scripts/history.cjs");
const source = { name: "Library", url: "https://example.org/books.json" };
const sample = { title: "C++", author: "Author", file: "a.pdf" };
function cache(t) {
  const dir = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "archive-test-"),
  );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test("stable IDs and legacy bookmarks survive migration", () => {
  const [a, b, c] = readCatalog(
    [
      sample,
      { ...sample, title: "c++", file: "new.pdf" },
      { ...sample, title: "C", file: "c.pdf" },
    ],
    source,
  );
  assert.equal(a.id, b.id);
  assert.equal(merge([a, b, c]).length, 2);
  assert.ok(
    merge([a, b])[0].aliases.includes(
      source.url + "#https://example.org/new.pdf",
    ),
  );
});
test("generated IDs preserve old book links and ignore custom IDs", () => {
  const row = { isbn: "9781680502718", url: "https://example.org/book.epub" };
  const [book] = readCatalog([row], { name: "Nira", url: "./books.json" });
  assert.equal(book.id, "isbn-9781680502718");
  assert.ok(book.aliases.includes("ray-tracer"));
  const [hosted] = readCatalog([{ ...row, id: "custom" }], source);
  assert.equal(hosted.id, book.id);
  assert.ok(hosted.aliases.includes(source.url + "#custom"));
});

test("equivalent ISBNs merge while other editions remain separate", () => {
  const books = readCatalog(
    ["0306406152", "9780306406157", "9781484200773"].map((isbn, i) => ({
      ...sample,
      isbn,
      file: i + ".pdf",
    })),
    source,
  );
  assert.equal(books[0].id, "isbn-9780306406157");
  assert.equal(books[0].id, books[1].id);
  assert.equal(merge(books).length, 2);
  assert.throws(
    () => readCatalog([{ ...sample, isbn: "9781484200774" }], source),
    /check digit/,
  );
});
test("conditional sync keeps last successful mirror check after a 404", async (t) => {
  const cacheDir = cache(t);
  let second = false;
  const fetch = async (url, method, options) => {
    if (method === "HEAD") return second ? 404 : 200;
    if (!second) return { text: JSON.stringify([sample]), etag: "v1" };
    assert.equal(options.headers["If-None-Match"], "v1");
    return { unchanged: true };
  };
  const run = async () =>
    (await sync([source], { fetch, cacheDir, check: true, strict: true }))[0]
      .copies[0];
  const a = await run();
  second = true;
  const b = await run();
  assert.ok(a.lastSuccess);
  assert.equal(b.lastSuccess, a.lastSuccess);
  assert.equal(b.status, "missing");
});
test("ISBN metadata and jackets are reused and respect overrides", async (t) => {
  const cacheDir = cache(t);
  let requests = 0;
  const fetch = async (url, method, options) => {
    requests++;
    if (options?.binary) {
      const body = Buffer.alloc(300);
      body.writeUInt16BE(0xffd8);
      return { body };
    }
    return JSON.stringify({
      "ISBN:9781484200773": {
        title: "Pro Git",
        authors: [{ name: "Scott" }],
        publish_date: "May 2014",
      },
    });
  };
  for (let i = 0; i < 2; i++) {
    const books = readCatalog(
      [{ isbn: "9781484200773", author: "Manual", file: "git.pdf" }],
      source,
    );
    await enrich(books, { cacheDir, fetch });
    await cacheCovers(books, { cacheDir, fetch, output: cacheDir + "/site" });
    assert.equal(books[0].author, "Manual");
    assert.equal(books[0].year, "2014");
    assert.equal(books[0].title, "Pro Git");
    assert.ok(fs.existsSync(cacheDir + "/site/" + books[0].coverUrl));
  }
  assert.equal(requests, 2);
});
test("history ignores health changes and tracks link changes", (t) => {
  const dir = cache(t);
  const books = readCatalog([sample], source);
  history(books, dir);
  books[0].copies[0].status = "available";
  history(books, dir);
  history(readCatalog([{ ...sample, file: "b.pdf" }], source), dir);
  history([], dir);
  assert.deepEqual(
    JSON.parse(fs.readFileSync(dir + "/history.json")).events.map(
      (e) => e.action,
    ),
    ["added", "updated", "removed"],
  );
});
test("indexed search matches plain search", () => {
  const books = indexBooks(
    readCatalog(
      Array.from({ length: 201 }, (_, i) => ({
        ...sample,
        file: i + ".pdf",
        title: "Book " + i,
        publisher: "Press",
      })),
      source,
    ),
  );
  const indexed = books.slice();
  indexed.postings = searchIndex(books);
  for (const query of [
    "book 201",
    "book 20 press",
    "example.org pdf",
    "1",
    "missing",
    "200",
  ])
    assert.deepEqual(
      findBooks(indexed, { query }),
      findBooks(books, { query }),
    );
});
