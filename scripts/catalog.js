// Convert contributor records to plain data before anything reaches the browser.
const { hash } = require("./cache.cjs");

const { httpsUrl, edition, isbnError } = require("./validation.js");

function registry(rows) {
  if (rows?.length > 20) throw Error("At most 20 catalogs are supported.");
  if (!Array.isArray(rows) || !rows.length)
    throw new Error("Expected sources in data/sources.json");
  const names = new Set(),
    urls = new Set();
  return rows.map((row) => {
    const name = row.name?.trim();
    const url = row.url === "./books.json" ? row.url : httpsUrl(row.url).href;
    if (!name || name.length > 80 || names.has(name) || urls.has(url))
      throw new Error("Each source needs a unique name and URL.");
    names.add(name);
    urls.add(url);
    return { name, url };
  });
}

// A mirror may be a plain URL or an object with its own format and name.
function readCopies(row, source, base, fail) {
  const mirrors = row.mirrors === undefined ? [] : row.mirrors;
  if (!Array.isArray(mirrors)) fail("mirrors must be an array.");
  if (mirrors.length > 10) fail("Use at most 10 mirrors per book.");
  const links = new Map();
  for (const entry of [row, ...mirrors]) {
    const item = typeof entry === "string" ? { url: entry } : entry;
    if (!item || typeof item !== "object" || Array.isArray(item))
      fail("Invalid mirror.");
    const path = item.url ?? item.file;
    if (
      typeof path !== "string" ||
      !path.trim() ||
      path.length > 4096 ||
      (item.url !== undefined && item.file !== undefined)
    )
      fail("Provide one URL or file path per source.");
    const link = httpsUrl(path.trim(), base);
    if (links.has(link.href)) continue;
    const extension = link.pathname.match(/\.(pdf|epub)$/i)?.[1].toUpperCase();
    const format =
      item.format === undefined
        ? extension || "WEB"
        : String(item.format).toUpperCase();
    if (!["PDF", "EPUB", "WEB"].includes(format)) fail("Unknown format.");
    const name = item.name ?? (entry === row ? source.name : link.hostname);
    if (typeof name !== "string" || !name.trim() || name.length > 80)
      fail("Invalid source name.");
    if (
      item.sha256 !== undefined &&
      (typeof item.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(item.sha256))
    )
      fail("Expected a SHA-256 checksum.");
    if (
      item.size !== undefined &&
      (!Number.isSafeInteger(item.size) || item.size <= 0)
    )
      fail("File size must be a positive byte count.");
    links.set(link.href, {
      ...(item.sha256 && { sha256: item.sha256.toLowerCase() }),
      ...(item.size && { size: item.size }),
      name: name.trim(),
      url: link.href,
      format,
      status: "unchecked",
    });
  }
  return [...links.values()];
}

function readCatalog(rows, source) {
  if (Buffer.byteLength(JSON.stringify(rows) || "") > 2_000_000)
    throw Error("Catalog exceeds 2 MB.");
  if (!Array.isArray(rows) || rows.length > 5000)
    throw new Error("Expected an array of up to 5000 books.");
  const base = source.url.startsWith("https:") ? source.url : undefined;
  const seen = new Set();
  return rows.map((row, i) => {
    function fail(message) {
      throw new Error("Book " + (i + 1) + ": " + message);
    }
    function text(key) {
      const value = row[key] ?? "";
      if (typeof value !== "string" || value.length > 4096)
        fail("Invalid " + key);
      return value.trim();
    }
    if (!row || typeof row !== "object") fail("Expected an object.");
    const title = text("title"),
      author = text("author");
    const copies = readCopies(row, source, base, fail);
    const isbn = text("isbn").replace(/[\s-]/g, "").toUpperCase();
    const problem = isbnError(isbn);
    if (problem) fail(problem);
    if (
      (row.title !== undefined && !title) ||
      (row.author !== undefined && !author)
    )
      fail("Remove blank fields or enter a value.");
    if (!isbn && (!title || !author))
      fail("Provide an ISBN or both title and author.");
    const year = row.year == null ? "" : String(row.year);
    if (year && !/^\d{4}$/.test(year)) fail("Expected a four-digit year.");
    const id = isbn
      ? "isbn-" + edition(isbn)
      : "book-" + hash(identity({ title, author, year })).slice(0, 24);
    const url = copies[0].url;
    if (seen.has(url)) fail("Duplicate link.");
    seen.add(url);

    let coverUrl = text("coverUrl");
    if (
      coverUrl.startsWith("assets/") &&
      !base &&
      (!/^assets\/covers\/[\w./-]+\.(?:jpe?g|png|webp)$/i.test(coverUrl) ||
        coverUrl.includes(".."))
    )
      fail("Use a JPEG, PNG or WebP file in assets/covers/.");
    if (coverUrl && !(!base && /^assets\/[\w./-]+$/.test(coverUrl))) {
      const image = httpsUrl(coverUrl, base);
      if (base && image.origin !== new URL(base).origin)
        fail("Use a same-origin cover.");
      coverUrl = image.href;
    }
    const cover = row.cover ?? i % 10;
    if (!Number.isInteger(cover) || cover < 0 || cover > 9)
      fail("Invalid cover number.");
    return {
      id,
      year,
      publisher: text("publisher"),
      language: text("language"),
      title,
      author,
      isbn,
      topic: text("topic"),
      summary: text("summary"),
      cover,
      coverUrl,
      copies,
    };
  });
}

function identity(book) {
  // Preserve meaningful punctuation in names such as C++, C# and .NET.
  const normalize = (value) =>
    value
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s,;:!?"“”‘’'–—-]+/gu, " ")
      .trim();
  return JSON.stringify([
    normalize(book.title),
    normalize(book.author),
    book.year || "",
  ]);
}
function merge(records) {
  const titles = new Map(),
    editions = new Map(),
    links = new Map(),
    ids = new Set(),
    books = [];
  // Match an unnumbered copy only when title, author and year identify one edition.
  const exact = new Map();
  for (const record of records) {
    if (!record.isbn || !record.title || !record.author || !record.year)
      continue;
    const title = identity(record),
      key = edition(record.isbn);
    exact.set(title, exact.has(title) && exact.get(title) !== key ? null : key);
  }
  for (let record of records) {
    const inferred = !record.isbn && exact.get(identity(record));
    if (inferred)
      record = { ...record, isbn: inferred, id: "isbn-" + inferred };
    const key = edition(record.isbn);
    const titleKey = identity(record);
    const linked = record.copies.map((c) => links.get(c.url)).filter(Boolean);
    const existing =
      (key ? editions.get(key) : titles.get(titleKey)) || linked[0];
    if (linked.some((b) => b !== existing))
      throw Error("A mirror links two different editions.");
    if (
      existing &&
      existing.year &&
      record.year &&
      existing.year !== record.year &&
      (!key || !existing.isbn)
    )
      throw Error("Conflicting years share a URL.");
    if (existing && !key && !existing.isbn && identity(existing) !== titleKey)
      throw Error("Conflicting editions share a URL.");
    if (existing?.isbn && key && edition(existing.isbn) !== key)
      throw new Error("Conflicting ISBNs for a single URL");
    const book = existing || { ...record, copies: [] };
    if (!existing) {
      if (ids.has(book.id)) throw new Error("Duplicate book ID: " + book.id);
      ids.add(book.id);
      books.push(book);
    }
    if (existing) {
      for (const field of [
        "isbn",
        "title",
        "author",
        "year",
        "topic",
        "publisher",
        "language",
        "summary",
        "coverUrl",
      ])
        book[field] ||= record[field];
    }
    if (!key) titles.set(titleKey, book);
    for (const copy of record.copies) {
      if (links.has(copy.url)) {
        const old = book.copies.find((c) => c.url === copy.url);
        if (old.sha256 && copy.sha256 && old.sha256 !== copy.sha256)
          throw Error("Conflicting checksums.");
        continue;
      }
      if (book.copies.length >= 11)
        throw Error("Too many mirrors for " + book.id);
      book.copies.push(copy);
      links.set(copy.url, book);
    }
    if (key && !editions.has(key)) editions.set(key, book);
  }
  return books;
}

module.exports = { httpsUrl, registry, readCatalog, merge };
