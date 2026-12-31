// Convert contributor records to plain data before anything reaches the browser.
const { hash } = require("./cache.cjs");

function httpsUrl(value, base) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 4096 ||
    /[\\\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|%(?:0a|0d|00)/i.test(
      value,
    )
  )
    throw Error("Invalid URL.");
  const url = new URL(value, base);
  const sensitive =
    /^(?:(?:access|refresh|id|auth|oauth|api)?token|api(?:key|secret)|password|passwd|secret|clientsecret|authorization|auth|signature|sig|xamz(?:signature|credential|securitytoken)|xgoogsignature|sessionid|privatekey)$/i;
  for (const params of [
    url.searchParams,
    new URLSearchParams(url.hash.slice(1)),
  ])
    for (const key of params.keys())
      if (
        sensitive.test(key.replace(/[-_]/g, "")) ||
        key.toLowerCase() === "key"
      )
        throw Error(
          "Use a permanent link without secrets or signed credentials.",
        );
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hostname.endsWith(".") ||
    url.hostname.includes("..") ||
    url.hostname.startsWith("[") ||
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
