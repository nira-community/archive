const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { readCatalog, merge } = require("./catalog.js");
const request = require("./network.cjs");

function parse(text, source) {
  return readCatalog(JSON.parse(text.replace(/^\uFEFF/, "")), source);
}

async function remote(source, fetch, cacheDir) {
  const key = createHash("sha256").update(source.url).digest("hex");
  const path = cacheDir + "/" + key + ".json";
  try {
    const text = await fetch(source.url, "GET");
    const books = parse(text, source);
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path, JSON.stringify({ time: Date.now(), text }));
    return books;
  } catch (error) {
    console.warn("Source unavailable:", source.name, error.message);
    if (fs.existsSync(path)) {
      try {
        const cached = JSON.parse(fs.readFileSync(path, "utf8"));
        if (Date.now() - cached.time < 7 * 86400000) {
          console.warn("Using previous catalog for", source.name);
          return parse(cached.text, source);
        }
      } catch {
        console.warn("Ignoring invalid cache.");
      }
    }
    return null;
  }
}

async function checkLinks(books, fetch, eligible) {
  const queue = books
    .flatMap((book) => book.copies)
    .filter((copy) => eligible.has(copy));
  // A denied HEAD or redirect does not prove the book is missing.
  async function worker() {
    while (queue.length) {
      const copy = queue.pop();
      try {
        const code = await fetch(copy.url, "HEAD");
        if (code >= 200 && code < 300) copy.status = "available";
        if (code === 404 || code === 410) copy.status = "missing";
      } catch {
        /* Keep unknown links usable. */
      }
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  const rank = { available: 0, unchecked: 1, missing: 2 };
  for (const book of books)
    book.copies.sort((a, b) => rank[a.status] - rank[b.status]);
}

async function sync(
  sources,
  { check = false, fetch = request, cacheDir = ".catalog-cache" } = {},
) {
  const records = [];
  const eligible = new Set();
  let failed = false;
  for (const source of sources) {
    const rows =
      source.url === "./books.json"
        ? parse(fs.readFileSync("data/books.json", "utf8"), source)
        : await remote(source, fetch, cacheDir);
    if (rows === null) {
      failed = true;
      continue;
    }
    console.log(source.name + ": " + rows.length + " records");
    // A remote catalog cannot instruct the build to probe arbitrary third parties.
    if (check) {
      const origin =
        source.url === "./books.json" ? null : new URL(source.url).origin;
      for (const book of rows)
        for (const copy of book.copies) {
          if (!origin || new URL(copy.url).origin === origin)
            eligible.add(copy);
        }
    }
    records.push(...rows);
  }
  const books = merge(records);
  if (!books.length && failed)
    throw new Error("No usable books. Refusing to replace the catalog.");
  if (check) await checkLinks(books, fetch, eligible);
  return books;
}
module.exports = sync;
