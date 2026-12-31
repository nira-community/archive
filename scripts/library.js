// Keep one searchable string per title and one per source. All source-specific
// terms must match the same copy, even when an edition has several mirrors.
function indexBooks(records) {
  return records.map((book) => ({
    ...book,
    topic: book.topic || "General",
    searchText: [
      book.title,
      book.author,
      book.topic || "General",
      book.summary,
      book.isbn,
      book.publisher,
      book.year,
      book.language,
    ]
      .join(" ")
      .toLowerCase(),
    sources: book.copies.map((copy) =>
      [copy.name, copy.format, new URL(copy.url).hostname]
        .join(" ")
        .toLowerCase(),
    ),
  }));
}

function findBooks(
  books,
  { query = "", topic = "", sort = "", saved = null } = {},
) {
  const isbn = query
    .replace(/^isbn(?:-1[03])?:?\s*/i, "")
    .replace(/[\s-]/g, "")
    .toUpperCase();
  if (/^(?:\d{9}[\dX]|97[89]\d{10})$/.test(isbn)) query = isbn;
  const terms = query.toLowerCase().match(/\S+/g) || [];
  const matches = books.filter((book) => {
    if (saved && !saved.has(book.id)) return false;
    if (topic && topic !== book.topic) return false;
    if (!terms.length) return true;
    return book.sources.some((source) =>
      terms.every(
        (term) => book.searchText.includes(term) || source.includes(term),
      ),
    );
  });
  if (sort === "recent")
    matches.sort((a, b) => (b.addedAt || "").localeCompare(a.addedAt || ""));
  else if (sort) matches.sort((a, b) => a[sort].localeCompare(b[sort]));
  return matches;
}

async function loadLibrary() {
  if (location.protocol === "file:") {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "scripts/catalog.local.js";
      script.onload = resolve;
      script.onerror = () =>
        reject(
          new Error("Run node scripts/build.cjs to prepare the local catalog."),
        );
      document.head.append(script);
    });
    return indexBooks(window.localBooks);
  }
  const response = await fetch("data/catalog.json", { cache: "no-cache" });
  if (!response.ok)
    throw new Error(
      "Could not load data/catalog.json (" + response.status + ").",
    );
  return indexBooks(await response.json());
}

if (typeof module !== "undefined") module.exports = { indexBooks, findBooks };
