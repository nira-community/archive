const fs = require("node:fs");
const { hash, read, write, day } = require("./cache.cjs");
const { readCatalog, merge } = require("./catalog.js");
const request = require("./network.cjs");

function parse(text, source) {
  return readCatalog(JSON.parse(text.replace(/^\uFEFF/, "")), source);
}

async function remote(source, fetch, cacheDir, strict) {
  const path = cacheDir + "/" + hash(source.url) + ".json";
  const cached = read(path);
  const headers = {};
  if (cached?.etag) headers["If-None-Match"] = cached.etag;
  if (cached?.modified) headers["If-Modified-Since"] = cached.modified;
  try {
    const response = await fetch(source.url, "GET", {
      headers,
      detailed: true,
    });
    const next = response.unchanged
      ? cached
      : typeof response === "string"
        ? { text: response }
        : response;
    const books = parse(next.text, source);
    write(path, { ...next, time: Date.now() });
    return books;
  } catch (error) {
    if (strict) throw error;
    console.warn("Source unavailable:", source.name, error.message);
    if (cached) {
      try {
        if (Date.now() - cached.time < 7 * day) {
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

async function checkLinks(books, fetch, eligible, cacheDir) {
  const path = cacheDir + "/health.json";
  const previous = read(path, {}),
    current = {};
  const queue = books
    .flatMap((book) => book.copies)
    .filter((copy) => eligible.has(copy));
  // A denied HEAD or redirect does not prove the book is missing.
  async function worker() {
    while (queue.length) {
      const copy = queue.pop();
      const key = hash(copy.url);
      copy.lastSuccess = previous[key]?.lastSuccess || null;
      copy.checkedAt = new Date().toISOString();
      try {
        let code = await fetch(copy.url, "HEAD");
        if (code === 405 || code === 501)
          code = await fetch(copy.url, "GET", {
            probe: true,
            headers: { Range: "bytes=0-0" },
          });
        if (code >= 200 && code < 300 && code !== 204)
          copy.status = "available";
        if (code === 401 || code === 403) copy.status = "denied";
        if (code >= 500 || code === 429) copy.status = "temporary";
        if (copy.status === "available") copy.lastSuccess = copy.checkedAt;
        if (code === 404 || code === 410) copy.status = "missing";
      } catch {
        /* Keep unknown links usable. */
      }
      current[key] = {
        status: copy.status,
        lastSuccess: copy.lastSuccess,
        checkedAt: copy.checkedAt,
      };
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  write(path, current);
  const rank = {
    available: 0,
    unchecked: 1,
    temporary: 2,
    denied: 3,
    missing: 4,
  };
  for (const book of books)
    book.copies.sort((a, b) => rank[a.status] - rank[b.status]);
}

async function sync(
  sources,
  {
    check = false,
    strict = false,
    fetch = request,
    cacheDir = ".catalog-cache",
  } = {},
) {
  const records = [];
  const eligible = new Set();
  let failed = false;
  for (const source of sources) {
    const rows =
      source.url === "./books.json"
        ? parse(fs.readFileSync("data/books.json", "utf8"), source)
        : await remote(source, fetch, cacheDir, strict);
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
    if (records.length + rows.length > 10000)
      throw Error("Combined catalog exceeds 10,000 entries.");
    records.push(...rows);
  }
  const books = merge(records);
  if (failed)
    throw new Error(
      "Source unavailable without a recent backup. Keeping the last catalog.",
    );
  if (check) await checkLinks(books, fetch, eligible, cacheDir);
  return books;
}
module.exports = sync;
