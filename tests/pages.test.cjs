const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const publishPages = require("../scripts/pages.cjs");

test("public book pages have crawlable text, safe metadata and sitemap links", (t) => {
  const dir = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "nira-pages-"),
  );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.copyFileSync(
    path.resolve(__dirname, "../index.html"),
    path.join(dir, "index.html"),
  );
  const book = {
    id: "book-" + "a".repeat(24),
    title: 'C & C++ "$&"',
    author: "A < B",
    summary: "</script><script>alert(1)</script>",
    coverUrl: "covers/sample.jpg",
    copies: [{ url: "https://private.example/file" }],
  };
  const isbn = "9780136108047";
  publishPages(dir, [book, { ...book, isbn, id: "isbn-" + isbn }]);
  const read = (name) => fs.readFileSync(path.join(dir, name), "utf8");
  const file = book.id + ".html";
  const page = read(file);
  assert.ok(page.includes('id="book-page"'));
  assert.ok(page.includes('id="download-row"'));
  for (const id of ["book-card", "contribute-page", "about-page"]) {
    assert.ok(read("index.html").includes('id="' + id + '"'));
    assert.ok(!page.includes('id="' + id + '"'));
  }
  assert.ok(!page.includes("scripts/contribute.js"));
  assert.ok(read("index.html").includes("./" + file));
  assert.ok(read("sitemap.xml").includes("/archive/" + file + "</loc>"));
  assert.ok(
    read("sitemap.xml").includes("/archive/isbn-" + isbn + ".html</loc>"),
  );
  assert.ok(page.includes("<h1>C &amp; C++ &quot;$&amp;&quot;</h1>"));
  assert.ok(
    page.includes(
      'rel="canonical" href="https://nira-community.github.io/archive/' +
        file +
        '"',
    ),
  );
  assert.ok(
    page.includes(
      'property="og:image" content="https://nira-community.github.io/archive/covers/sample.jpg"',
    ),
  );
  assert.ok(!page.includes("private.example"));
  assert.ok(!page.includes(book.summary));
  const data = JSON.parse(
    page.split('type="application/ld+json">')[1].split("</script>")[0],
  );
  assert.equal(data["@type"], "Book");
  assert.equal(data.name, book.title);
  assert.equal(data.description, book.summary);
});
