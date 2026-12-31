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

const { domainPolicy, checkLinks } = require("./links.cjs");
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
  const policy = await domainPolicy(cacheDir, check && fetch === request);
  let failed = false;
  for (const source of sources) {
    if (
      source.url !== "./books.json" &&
      policy.blocked(new URL(source.url).hostname)
    )
      throw Error("Blocked catalog host.");
    const rows =
      source.url === "./books.json"
        ? parse(fs.readFileSync("data/books.json", "utf8"), source)
        : await remote(source, fetch, cacheDir, strict);
    if (rows === null) {
      failed = true;
      continue;
    }
    console.log(source.name + ": " + rows.length + " records");
    for (const book of rows)
      if (
        book.coverUrl.startsWith("https://") &&
        policy.blocked(new URL(book.coverUrl).hostname)
      )
        book.coverUrl = "";
    if (records.length + rows.length > 10000)
      throw Error("Combined catalog exceeds 10,000 entries.");
    records.push(...rows);
  }
  const books = merge(records);
  if (failed)
    throw new Error(
      "Source unavailable without a recent backup. Keeping the last catalog.",
    );
  await checkLinks(books, { fetch, cacheDir, check, policy });
  return books;
}
module.exports = sync;
