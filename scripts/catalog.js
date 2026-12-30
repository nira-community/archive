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
    throw new Error("Use a public HTTPS URL without credentials or custom ports.");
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
      if (typeof value !== "string" || value.length > 4096) fail("Invalid " + key);
      return value.trim();
    }
    if (!row || typeof row !== "object") fail("Expected an object.");
    const title = text("title"),
      author = text("author");
    if (!title || !author) fail("Title and author are required.");
    const file = text("file") || text("url");
    if (!file || (text("file") && text("url"))) fail("Provide file or url.");
    const link = httpsUrl(file, base);
    // Contributor-controlled links cannot make build requests to unrelated hosts.
    if (base && link.origin !== new URL(base).origin) fail("Host files on the catalog origin.");
    const id = text("id") || link.href;
    if (seen.has(id)) fail("Duplicate ID or link.");
    seen.add(id);
    const access = text("access").toLowerCase() || "open";
    const format =
      text("format").toUpperCase() ||
      link.pathname.match(/\.(pdf|epub)$/i)?.[1].toUpperCase() ||
      "WEB";
    if (!["open", "restricted"].includes(access) || !["PDF", "EPUB", "WEB"].includes(format))
      fail("Unknown access or format.");
    const isbn = text("isbn").replace(/[\s-]/g, "").toUpperCase();
    if (isbn && !/^(?:\d{9}[\dX]|97[89]\d{10})$/.test(isbn)) fail("Invalid ISBN.");
    let coverUrl = text("coverUrl");
    if (coverUrl && !(!base && /^assets\/[\w./-]+$/.test(coverUrl))) {
      const image = httpsUrl(coverUrl, base);
      if (base && image.origin !== link.origin) fail("Use a same-origin cover.");
      coverUrl = image.href;
    }
    const cover = row.cover ?? i % 10;
    if (!Number.isInteger(cover) || cover < 0 || cover > 9) fail("Invalid cover number.");
    const copy = {
      name: source.name,
      url: link.href,
      format,
      access,
      preview: row.preview !== false,
      status: "unchecked",
    };
    return {
      id: base ? source.url + "#" + id : id,
      title,
      author,
      isbn,
      topic: text("topic") || "General",
      summary: text("summary"),
      cover,
      coverUrl,
      copies: [copy],
    };
  });
}

// Match ISBN-10 with its ISBN-13 equivalent. Without an ISBN only identical URLs merge.
function edition(isbn) {
  if (isbn.length !== 10) return isbn;
  const digits = "978" + isbn.slice(0, 9);
  const sum = [...digits].reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0);
  return digits + ((10 - (sum % 10)) % 10);
}

function merge(records) {
  const editions = new Map(),
    links = new Map(),
    ids = new Set(),
    books = [];
  for (const record of records) {
    const copy = record.copies[0];
    const key = edition(record.isbn);
    const existing = links.get(copy.url) || (key && editions.get(key));
    const book = existing || { ...record, copies: [] };
    if (!existing) {
      if (ids.has(book.id)) throw new Error("Duplicate book ID: " + book.id);
      ids.add(book.id);
      books.push(book);
    }
    if (!links.has(copy.url)) book.copies.push(copy);
    links.set(copy.url, book);
    if (key && !editions.has(key)) editions.set(key, book);
  }
  return books;
}

module.exports = { httpsUrl, registry, readCatalog, merge };
