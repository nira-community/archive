const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { registry, readCatalog, httpsUrl } = require("../scripts/catalog.js");
const { imageType } = require("../scripts/images.cjs");
const { enrich } = require("../scripts/metadata.cjs");
const { backup, recover } = require("../scripts/backup.cjs");
const sync = require("../scripts/sync.cjs");
const source = { name: "Demo", url: "https://demo.example.org/books.json" };
const row = {
  isbn: "9781680502718",
  url: "https://demo.example.org/book.epub",
};
function temp(t) {
  const dir = fs.mkdtempSync(
    require("node:path").join(require("node:os").tmpdir(), "archive-check-"),
  );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("reject oversized catalogs, excessive mirrors and sensitive parameters", () => {
  assert.throws(() => registry(Array(21).fill(source)), /20 catalogs/);
  assert.throws(
    () => readCatalog([{ ...row, mirrors: Array(11).fill(row.url) }], source),
    /10 mirrors/,
  );
  assert.throws(
    () => readCatalog([{ ...row, summary: "a".repeat(2000001) }], source),
    /2 MB/,
  );
  for (const suffix of [
    "?access_token=sample",
    "?X-Amz-Signature=sample",
    "#api_key=sample",
    "?password=sample",
    "%0d",
  ])
    assert.throws(() => httpsUrl(row.url + suffix));
  assert.equal(httpsUrl(row.url + "?usp=sharing").hostname, "demo.example.org");
});
test("validate cover signatures, size and local paths", () => {
  assert.throws(() => imageType(Buffer.alloc(2000001)));
  assert.throws(() =>
    imageType(Buffer.from("<html>Not an image despite a JPEG filename</html>")),
  );
  for (const coverUrl of [
    "assets/covers/../wrong.png",
    "assets/covers/file.svg",
  ])
    assert.throws(() =>
      readCatalog([{ ...row, coverUrl }], {
        name: "Demo",
        url: "./books.json",
      }),
    );
});
test("use work descriptions, classify subjects, cache and respect manual fields", async (t) => {
  const cacheDir = temp(t);
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    if (url.endsWith("/books/OL123M.json"))
      return JSON.stringify({ works: [{ key: "/works/OL12W" }] });
    if (url.endsWith("/works/OL12W.json"))
      return JSON.stringify({ description: { value: "A test description." } });
    return JSON.stringify({
      "ISBN:9781680502718": {
        key: "/books/OL123M",
        title: "Book",
        authors: [{ name: "Author" }],
        subjects: [{ name: "Computer graphics" }],
      },
    });
  };
  const [book] = readCatalog([row], source);
  await enrich([book], { cacheDir, fetch });
  assert.equal(book.topic, "Graphics");
  assert.equal(book.summary, "A test description.");
  const [manual] = readCatalog(
    [{ ...row, topic: "General", summary: "Manual" }],
    source,
  );
  await enrich([manual], { cacheDir, fetch });
  assert.equal(manual.topic, "General");
  assert.equal(manual.summary, "Manual");
  assert.equal(calls.length, 3);
});
test("handle HEAD rejection and distinguish denied and temporary responses", async (t) => {
  const cacheDir = temp(t);
  const data = { ...row, mirrors: ["denied", "temporary"] };
  const fetch = async (url, method, opts) => {
    if (url === source.url) return JSON.stringify([data]);
    if (url.endsWith("denied")) return 403;
    if (url.endsWith("temporary")) return 503;
    if (method === "HEAD") return 405;
    return opts.probe && opts.headers.Range === "bytes=0-0" ? 206 : 500;
  };
  const [book] = await sync([source], { cacheDir, fetch, check: true });
  assert.deepEqual(
    book.copies.map((c) => c.status),
    ["available", "temporary", "denied"],
  );
});
test("recover both snapshots without overwriting existing files", (t) => {
  const dir = temp(t);
  const books = readCatalog([row], source);
  backup(books, dir);
  books[0].title = "New";
  backup(books, dir);
  backup([], dir);
  for (const version of ["latest", "previous"]) {
    const output = dir + "/" + version;
    recover(version, dir, output);
    assert.equal(
      JSON.parse(fs.readFileSync(output + "/resolved.json"))[0].title,
      version === "latest" ? "New" : "",
    );
    assert.throws(() => recover(version, dir, output));
  }
});
