const { read, write, day, hash } = require("./cache.cjs");
const { setTimeout: wait } = require("node:timers/promises");
const { imageType } = require("./images.cjs");

const topics = [
  ["Graphics", /computer graphics|ray trac|rendering|opengl|vulkan/i],
  [
    "Systems",
    /operating system|computer architecture|computer systems|kernel|systems programming/i,
  ],
  [
    "Languages",
    /programming language|c\+\+|python|javascript|rust programming/i,
  ],
  ["Databases", /database|\bsql\b/i],
  ["Networking", /computer network|tcp\/ip/i],
  ["Algorithms", /algorithms|data structures/i],
  ["Tools", /version control|\bgit\b/i],
];
function classify(subjects) {
  if (!Array.isArray(subjects)) return;
  const text = subjects.map((s) => s?.name || s).join(" ");
  return topics.find(([, pattern]) => pattern.test(text))?.[0];
}
function description(item) {
  const value = item?.description?.value ?? item?.description;
  if (typeof value === "string") return value.trim().slice(0, 4096);
}
function metadata(entry) {
  const names = (list) =>
    list
      ?.map((item) => item.name)
      .filter(Boolean)
      .join(", ");
  return {
    edition: entry.key,
    summary: description(entry),
    topic: classify(entry.subjects),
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
    (id) => !cache[id]?.version || Date.now() - cache[id].time > 30 * day,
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
        if (item?.title)
          cache[id] = { version: 1, time: Date.now(), ...metadata(item) };
      }
      write(file, cache);
    } catch (error) {
      console.warn("Metadata lookup failed:", error.message);
      break;
    }
  }
  // Optional lookups share a time budget. Missing descriptions never block a build.
  const deadline = Date.now() + 120000;
  async function lookup(path) {
    await wait(1100);
    return JSON.parse(
      await fetch("https://openlibrary.org" + path + ".json", "GET"),
    );
  }
  let fallbackAvailable = true;
  for (const book of books) {
    let entry = cache[book.isbn];
    if (
      fallbackAvailable &&
      book.isbn &&
      Date.now() < deadline &&
      ((!entry?.author && !book.author) ||
        (!entry?.title && !book.title) ||
        (!entry && !book.language))
    ) {
      try {
        const extra = await googleBooks(book.isbn, fetch);
        if (extra) {
          entry ??= { version: 1, time: Date.now() };
          for (const [key, value] of Object.entries(extra))
            entry[key] ||= value;
          cache[book.isbn] = entry;
        }
      } catch {
        fallbackAvailable = false;
        console.warn("Fallback metadata unavailable for ISBN", book.isbn);
      }
    }
    if (
      entry &&
      (!entry.checkedWork || (!entry.languageChecked && !book.language)) &&
      Date.now() < deadline &&
      /^\/books\/OL\d+M$/.test(entry.edition) &&
      ((!book.summary && !entry.summary) ||
        (!book.topic && !entry.topic) ||
        (!book.language && !entry.languageChecked))
    ) {
      try {
        const edition = await lookup(entry.edition);
        entry.language = languageName(
          edition.languages?.[0]?.key?.split("/").pop(),
        );
        entry.languageChecked = true;
        entry.summary ||= description(edition);
        entry.topic ||= classify(edition.subjects);
        const key = edition.works?.[0]?.key;
        if (
          /^\/works\/OL\d+W$/.test(key) &&
          ((!book.summary && !entry.summary) || (!book.topic && !entry.topic))
        ) {
          const work = await lookup(key);
          entry.summary ||= description(work);
          entry.topic ||= classify(work.subjects);
        }
        entry.checkedWork = true;
      } catch {
        console.warn("Optional metadata unavailable for ISBN", book.isbn);
      }
    }
    for (const field of [
      "title",
      "author",
      "publisher",
      "year",
      "summary",
      "topic",
      "language",
    ]) {
      if (!book[field] && typeof entry?.[field] === "string")
        book[field] = entry[field];
    }
    book.topic ||= "General";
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
  write(file, cache);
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
    if (!url) continue;
    if (url.startsWith("assets/")) {
      fs.cpSync(url, output + "/" + url);
      continue;
    }
    const openLibrary = url.startsWith("https://covers.openlibrary.org/b/");
    book.coverUrl = "";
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
        const response = await fetch(url, "GET", {
          binary: true,
          coverRedirects: openLibrary,
        });
        const bytes = response.body;
        imageType(bytes);
        fs.mkdirSync(cacheDir + "/covers", { recursive: true });
        fs.writeFileSync(file, bytes);
      } catch {
        /* Keep the cached jacket or use the generated cover. */
      }
    }
    if (fs.existsSync(file)) {
      let type;
      const bytes = fs.readFileSync(file);
      try {
        type = imageType(bytes);
      } catch {
        continue;
      }
      const relative = "covers/" + hash(bytes) + "." + type;
      fs.mkdirSync(output + "/covers", { recursive: true });
      const target = output + "/" + relative;
      if (!fs.existsSync(target)) fs.writeFileSync(target, bytes);
      book.coverUrl = relative;
    }
  }
}
function languageName(code) {
  if (!/^[a-z]{2,3}$/i.test(code || "")) return "";
  return new Intl.DisplayNames(["en"], { type: "language" }).of(code);
}
async function googleBooks(isbn, fetch) {
  const data = JSON.parse(
    await fetch(
      "https://www.googleapis.com/books/v1/volumes?q=isbn:" +
        isbn +
        "&maxResults=3",
      "GET",
    ),
  );
  const info = data.items
    ?.map((x) => x.volumeInfo)
    .find((v) => v?.industryIdentifiers?.some((i) => i.identifier === isbn));
  if (!info) return;
  return {
    title: info.title,
    author: info.authors?.join(", "),
    publisher: info.publisher,
    year: info.publishedDate?.match(/^\d{4}/)?.[0],
    language: languageName(info.language),
    summary: description(info),
    topic: classify(info.categories),
  };
}
module.exports = { enrich, cacheCovers, googleBooks };
