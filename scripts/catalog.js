// Convert contributor records to plain data before anything reaches the browser.
const { hash } = require("./cache.cjs");

// One-time compatibility map for the six links published before automatic IDs.
const oldBookmarks = {
  "isbn-9780136108047": "csapp-2",
  "isbn-9780134092669": "csapp-3",
  "isbn-9781138627000": "rtr-4",
  "isbn-9781680502718": "ray-tracer",
  "isbn-9780136871118": "cpp-tour-3",
  "isbn-9781985086593": "ostep-pdf",
};

function httpsUrl(value, base) {
  const url = new URL(value, base);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !url.hostname.includes(".") ||
    /^[\d.]+$/.test(url.hostname) ||
    /\.(localhost|local|internal)\.?$/i.test(url.hostname)
  ) {
    throw new Error(
      "Use a public HTTPS URL without credentials or custom ports.",
    );
  }
  return url;
}

function registry(rows) {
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
    links.set(link.href, {
      name: name.trim(),
      url: link.href,
      format,
      status: "unchecked",
    });
  }
  return [...links.values()];
}

function readCatalog(rows, source) {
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
    if (isbn && !/^(?:\d{9}[\dX]|97[89]\d{10})$/.test(isbn))
      fail("Invalid ISBN.");
    if (
      (row.title !== undefined && !title) ||
      (row.author !== undefined && !author)
    )
      fail("Remove blank fields or enter a value.");
    if (!isbn && (!title || !author))
      fail("Provide an ISBN or both title and author.");
    if (isbn) {
      const score = [...isbn].reduce(
        (sum, c, i) =>
          sum +
          (c === "X" ? 10 : Number(c)) *
            (isbn.length === 10 ? 10 - i : i % 2 ? 3 : 1),
        0,
      );
      if (score % (isbn.length === 10 ? 11 : 10))
        fail("Incorrect ISBN check digit.");
    }
    const year = row.year == null ? "" : String(row.year);
    if (year && !/^\d{4}$/.test(year)) fail("Expected a four-digit year.");
    const id = isbn
      ? "isbn-" + edition(isbn)
      : "book-" + hash(identity({ title, author, year })).slice(0, 24);
    const url = copies[0].url;
    if (seen.has(url)) fail("Duplicate link.");
    seen.add(url);

    const prefix = base ? source.url + "#" : "";
    const aliases = [prefix + url];
    if (source.url === "./books.json" && oldBookmarks[id])
      aliases.push(oldBookmarks[id]);
    const legacyId = text("id");
    if (base && legacyId) aliases.push(prefix + legacyId);
    let coverUrl = text("coverUrl");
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
      aliases,
      year,
      publisher: text("publisher"),
      title,
      author,
      isbn,
      topic: text("topic") || "General",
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
function edition(isbn) {
  if (isbn.length !== 10) return isbn;
  const digits = "978" + isbn.slice(0, 9);
  const sum = [...digits].reduce(
    (n, d, i) => n + Number(d) * (i % 2 ? 3 : 1),
    0,
  );
  return digits + ((10 - (sum % 10)) % 10);
}

function merge(records) {
  const titles = new Map(),
    editions = new Map(),
    links = new Map(),
    ids = new Set(),
    books = [];
  for (const record of records) {
    const primary = record.copies[0];
    const key = edition(record.isbn);
    const titleKey = identity(record);
    const existing =
      links.get(primary.url) ||
      (key ? editions.get(key) : titles.get(titleKey));
    if (existing?.isbn && key && edition(existing.isbn) !== key)
      throw new Error("Conflicting ISBNs for a single URL");
    const book = existing || { ...record, copies: [] };
    if (!existing) {
      if (ids.has(book.id)) throw new Error("Duplicate book ID: " + book.id);
      ids.add(book.id);
      books.push(book);
    }
    if (existing) {
      book.aliases = [
        ...new Set([...book.aliases, record.id, ...record.aliases]),
      ].filter((id) => id !== book.id);
      for (const field of [
        "isbn",
        "title",
        "author",
        "year",
        "publisher",
        "summary",
        "coverUrl",
      ])
        book[field] ||= record[field];
    }
    if (!key) titles.set(titleKey, book);
    for (const copy of record.copies) {
      if (links.has(copy.url)) continue;
      book.copies.push(copy);
      links.set(copy.url, book);
    }
    if (key && !editions.has(key)) editions.set(key, book);
  }
  return books;
}

module.exports = { httpsUrl, registry, readCatalog, merge };
