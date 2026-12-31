const { read, write, day, hash } = require("./cache.cjs");
const { setTimeout: wait } = require("node:timers/promises");

function metadata(entry) {
  const names = (list) =>
    list
      ?.map((item) => item.name)
      .filter(Boolean)
      .join(", ");
  return {
    title: entry.title,
    author: names(entry.authors),
    publisher: names(entry.publishers),
    year: entry.publish_date?.match(/\b\d{4}\b/)?.[0],
    cover: entry.cover?.medium,
  };
}

// Only public records use this service. Batch ISBNs and keep overrides intact.
async function enrich(books, { fetch, cacheDir }) {
  const file = cacheDir + "/metadata.json";
  const cache = read(file, {});
  const ids = [...new Set(books.map((book) => book.isbn).filter(Boolean))];
  const pending = ids.filter(
    (id) => !cache[id] || Date.now() - cache[id].time > 30 * day,
  );
  for (let i = 0; i < pending.length; i += 20) {
    if (i) await wait(1100);
    const batch = pending.slice(i, i + 20);
    const keys = batch.map((id) => "ISBN:" + id).join(",");
    try {
      const result = JSON.parse(
        await fetch(
          "https://openlibrary.org/api/books?format=json&jscmd=data&bibkeys=" +
            keys,
          "GET",
        ),
      );
      for (const id of batch) {
        const item = result["ISBN:" + id];
        if (item?.title) cache[id] = { time: Date.now(), ...metadata(item) };
      }
      write(file, cache);
    } catch (error) {
      console.warn("Metadata lookup failed:", error.message);
      break;
    }
  }
  for (const book of books) {
    const entry = cache[book.isbn];
    for (const field of ["title", "author", "publisher", "year"]) {
      if (!book[field] && typeof entry?.[field] === "string")
        book[field] = entry[field];
    }
    if (!book.title || !book.author)
      throw new Error(
        "No title or author found for ISBN " +
          book.isbn +
          ". Supply both fields manually.",
      );
    if (
      !book.coverUrl &&
      /^https:\/\/covers\.openlibrary\.org\/b\/id\/\d+-M\.jpg/.test(
        entry?.cover,
      )
    )
      book.coverUrl = entry.cover;
  }
}

async function cacheCovers(books, { fetch, cacheDir, output }) {
  const fs = require("node:fs");
  let last = 0;
  const deadline = Date.now() + 10 * 60 * 1000;
  for (const book of books) {
    const url =
      book.coverUrl ||
      (book.isbn &&
        "https://covers.openlibrary.org/b/isbn/" +
          book.isbn +
          "-M.jpg?default=false");
    if (!url?.startsWith("https://covers.openlibrary.org/b/")) continue;
    const key = hash(url);
    const file = cacheDir + "/covers/" + key;
    if (
      Date.now() < deadline &&
      (!fs.existsSync(file) ||
        Date.now() - fs.statSync(file).mtimeMs > 30 * day)
    ) {
      try {
        await wait(Math.max(0, last + 1100 - Date.now()));
        last = Date.now();
        const response = await fetch(url, "GET", { binary: true });
        const bytes = response.body;
        if (
          !Buffer.isBuffer(bytes) ||
          bytes.length < 200 ||
          bytes.readUInt16BE(0) !== 0xffd8
        )
          throw Error("Invalid JPEG");
        fs.mkdirSync(cacheDir + "/covers", { recursive: true });
        fs.writeFileSync(file, bytes);
      } catch {
        /* Fall back to an older cached jacket or browser lookup. */
      }
    }
    if (fs.existsSync(file)) {
      const relative = "covers/" + key + ".jpg";
      fs.mkdirSync(output + "/covers", { recursive: true });
      fs.copyFileSync(file, output + "/" + relative);
      book.coverUrl = relative;
    }
  }
}
module.exports = { enrich, cacheCovers };
