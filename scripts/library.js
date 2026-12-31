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

// Posting lists narrow substring searches without changing final match semantics.
function searchIndex(books) {
  const postings = Object.create(null);
  books.forEach((book, index) => {
    const text = [book.searchText, ...book.sources].join(" ");
    const keys = new Set();
    for (let i = 0; i + 3 <= text.length; i++) keys.add(text.slice(i, i + 3));
    for (const key of keys) (postings[key] ??= []).push(index);
  });
  return postings;
}
function findBooks(
  books,
  {
    query = "",
    topic = "",
    publisher = "",
    year = "",
    language = "",
    sort = "",
    saved = null,
  } = {},
) {
  const isbn = query
    .replace(/^isbn(?:-1[03])?:?\s*/i, "")
    .replace(/[\s-]/g, "")
    .toUpperCase();
  if (/^(?:\d{9}[\dX]|97[89]\d{10})$/.test(isbn)) query = isbn;
  const terms = query.toLowerCase().match(/\S+/g) || [];
  let candidates = books;
  if (books.postings) {
    let best;
    for (const term of terms)
      for (let i = 0; i + 3 <= term.length; i++) {
        const hits = books.postings[term.slice(i, i + 3)];
        if (!hits) return [];
        if (!best || hits.length < best.length) best = hits;
      }
    if (best) candidates = best.map((i) => books[i]);
  }
  const matches = candidates.filter((book) => {
    if (saved && !saved.has(book.id)) return false;
    if (topic && topic !== book.topic) return false;
    if (
      (publisher && book.publisher !== publisher) ||
      (year && book.year !== year) ||
      (language && book.language !== language)
    )
      return false;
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
    return window.localBooks;
  }
  const response = await fetch("data/catalog.json", { cache: "no-cache" });
  if (!response.ok)
    throw new Error(
      "Could not load data/catalog.json (" + response.status + ").",
    );
  const records = await response.json();
  if (
    records[0]?.indexVersion &&
    !new URLSearchParams(location.search).has("book")
  ) {
    try {
      const index = await (
        await fetch("data/search.json", { cache: "no-cache" })
      ).json();
      if (index.version === records[0].indexVersion)
        records.postings = index.postings;
    } catch {
      /* Search still works without the optional index. */
    }
  }
  return records;
}

if (typeof module !== "undefined")
  module.exports = { indexBooks, findBooks, searchIndex };
