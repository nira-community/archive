// Convert contributor records to plain data before anything reaches the browser.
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

// A mirror may be a plain URL or an object with its own format and preview settings.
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
    if (item.preview !== undefined && typeof item.preview !== "boolean")
      fail("preview must be true or false.");
    // A sharing page may be labelled PDF or EPUB without serving the file itself.
    const preview = format !== "WEB" && (item.preview ?? extension === format);
    const name = item.name ?? (entry === row ? source.name : link.hostname);
    if (typeof name !== "string" || !name.trim() || name.length > 80)
      fail("Invalid source name.");
    links.set(link.href, {
      name: name.trim(),
      url: link.href,
      format,
      preview,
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
    if (!title || !author) fail("Title and author are required.");
    const copies = readCopies(row, source, base, fail);
    const id = text("id") || copies[0].url;
    if (seen.has(id)) fail("Duplicate ID or link.");
    seen.add(id);
    const isbn = text("isbn").replace(/[\s-]/g, "").toUpperCase();
    if (isbn && !/^(?:\d{9}[\dX]|97[89]\d{10})$/.test(isbn))
      fail("Invalid ISBN.");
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
      id: base ? source.url + "#" + id : id,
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

// Match ISBN-10 with its ISBN-13 equivalent. Without an ISBN only identical URLs merge.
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
  const editions = new Map(),
    links = new Map(),
    ids = new Set(),
    books = [];
  for (const record of records) {
    const primary = record.copies[0];
    const key = edition(record.isbn);
    const existing = links.get(primary.url) || (key && editions.get(key));
    const book = existing || { ...record, copies: [] };
    if (!existing) {
      if (ids.has(book.id)) throw new Error("Duplicate book ID: " + book.id);
      ids.add(book.id);
      books.push(book);
    }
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
