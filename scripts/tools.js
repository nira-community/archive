function checksumControl(expected) {
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Verify SHA-256";
  const value = document.createElement("code");
  value.textContent = expected;
  const input = document.createElement("input");
  input.type = "file";
  input.setAttribute("aria-label", "Check a downloaded file on this device");
  const output = document.createElement("output");
  output.textContent =
    "Your file stays on this device. A match only confirms the supplied checksum.";
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    if (file.size > 128 * 1024 * 1024) {
      output.textContent =
        "Over 128 MiB. Compare the checksum using a local utility.";
      return;
    }
    input.disabled = true;
    output.textContent = "Checking…";
    try {
      const bytes = new Uint8Array(
        await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
      );
      const actual = Array.from(bytes, (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
      output.textContent =
        actual === expected
          ? "Checksum matches."
          : "Checksum mismatch. Do not open this file.";
    } catch {
      output.textContent =
        "Could not check this file. Compare the checksum manually.";
    } finally {
      input.disabled = false;
    }
  };
  details.append(summary, value, input, output);
  return details;
}

function bookPath(id) {
  return location.protocol === "file:"
    ? "./index.html?book=" + encodeURIComponent(id)
    : "./" + encodeURIComponent(id) + ".html";
}

function bookTools(book, books) {
  const url = new URL(
    "./" + encodeURIComponent(book.id) + ".html",
    location.protocol === "file:"
      ? "https://nira-community.github.io/archive/"
      : location.href,
  );
  if (location.protocol !== "file:" && !document.body.dataset.book) {
    const canonical = document.createElement("link");
    canonical.rel = "canonical";
    canonical.href = url.href;
    document.head.append(canonical);
  }
  const feedback = $(".book-actions [role=status]");
  $(".copy-link").onclick = async () => {
    try {
      await navigator.clipboard.writeText(url.href);
      feedback.textContent = "Link copied.";
    } catch {
      feedback.textContent = url.href;
    }
  };
  if (navigator.share) {
    $(".share").hidden = false;
    $(".share").onclick = async () => {
      try {
        await navigator.share({ title: book.title, url: url.href });
      } catch (e) {
        if (e.name !== "AbortError")
          feedback.textContent = "Use Copy link to share.";
      }
    };
  }
  const feed = book.feedTime;
  $(".check-note").textContent =
    (feed
      ? "Domain list updated " +
        new Date(feed).toISOString().slice(0, 10) +
        (Date.now() - feed > 7 * 86400000 ? " (outdated)" : "") +
        ". "
      : "Threat feed unavailable. ") + "Link checks don’t scan files.";
  const related = relatedBooks(book, books);
  if (!related.length) return;
  const section = document.createElement("section");
  section.className = "related";
  const heading = document.createElement("h2");
  heading.textContent = "Related books";
  section.append(heading);
  for (const match of related) {
    const a = document.createElement("a");
    a.href = bookPath(match.id);
    a.textContent = match.title;
    section.append(a);
  }
  $("main").append(section);
}

function relatedBooks(book, books) {
  const authors = (b) =>
    b.author
      .toLowerCase()
      .split(/\s*(?:,|&| and )\s*/)
      .filter(Boolean);
  const names = new Set(authors(book));
  return books
    .filter((b) => b.id !== book.id)
    .map((b) => ({
      b,
      score:
        (authors(b).some((n) => names.has(n)) ? 2 : 0) +
        (book.topic !== "General" && book.topic === b.topic ? 1 : 0),
    }))
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((x) => x.b);
}

function exportRows(results) {
  return results
    .map(
      ({
        id,
        title,
        author,
        topic,
        summary,
        isbn,
        publisher,
        year,
        language,
        copies,
      }) => {
        const [primary, ...mirrors] = copies
          .filter((c) => c.status !== "blocked")
          .map(({ url, format, name, sha256, size }) => ({
            url,
            format,
            name,
            sha256,
            size,
          }));
        if (!primary) return null;
        return {
          id,
          title,
          author,
          isbn,
          topic,
          year,
          publisher,
          language,
          summary,
          ...primary,
          mirrors,
        };
      },
    )
    .filter(Boolean);
}
function csv(rows) {
  const fields = [
    "title",
    "author",
    "isbn",
    "topic",
    "year",
    "publisher",
    "language",
    "summary",
    "name",
    "format",
    "url",
    "size",
    "sha256",
    "id",
  ];
  const escape = (value) => {
    let text = String(value ?? "");
    if (/^\s*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const lines = rows.flatMap((row) =>
    [row, ...row.mirrors.map((m) => ({ ...row, ...m }))].map((r) =>
      fields.map((f) => escape(r[f])).join(","),
    ),
  );
  return [fields.join(","), ...lines].join("\r\n");
}
function exportBooks(results, type) {
  const rows = exportRows(results);
  const text = type === "csv" ? csv(rows) : JSON.stringify(rows, null, 2);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], {
      type: type === "csv" ? "text/csv;charset=utf-8" : "application/json",
    }),
  );
  a.download = "nira-books." + type;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
// A quoted field can span lines. Consume its delimiter in the same step.
function readCsv(text) {
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n?|\n|$)/y;
  const rows = [];
  let headers,
    cells = [];
  while (field.lastIndex < text.length) {
    const match = field.exec(text);
    if (!match) throw Error("Invalid CSV");
    const [, quoted, plain, delimiter] = match;
    cells.push(plain ?? quoted.replaceAll('""', '"'));
    if (delimiter === ",") continue;
    if (!headers) headers = cells;
    else {
      if (headers.length !== cells.length) throw Error("Invalid CSV row");
      rows.push(
        Object.fromEntries(
          headers.map((key, i) => [
            key,
            cells[i].replace(/^'(?=\s*[=+@-])/, ""),
          ]),
        ),
      );
    }
    cells = [];
  }
  if (
    cells.length ||
    !headers?.includes("title") ||
    !headers.includes("author")
  )
    throw Error("Invalid export");
  return rows;
}

function importBooks(text, type, books) {
  text = text.replace(/^\uFEFF/, "");
  const rows = type === "csv" ? readCsv(text) : JSON.parse(text);
  if (!Array.isArray(rows)) throw Error("Expected a list of books");

  // Older exports lack IDs. Only restore an unambiguous edition.
  const key = ({ title, author, year }) =>
    JSON.stringify([title, author, String(year ?? "")]);
  const catalog = new Map();
  for (const book of books) {
    const edition = key(book);
    catalog.set(edition, catalog.has(edition) ? null : book.id);
    if (book.isbn) catalog.set("isbn:" + book.isbn, book.id);
    catalog.set("id:" + book.id, book.id);
  }
  const ids = new Set();
  const missing = new Set();
  for (const row of rows) {
    if (typeof row?.title !== "string" || typeof row.author !== "string")
      throw Error("Invalid book");
    const ref = row.id
      ? "id:" + row.id
      : row.isbn
        ? "isbn:" + row.isbn
        : key(row);
    const id = catalog.get(ref);
    if (id) ids.add(id);
    else missing.add(ref);
  }
  return { ids, unmatched: missing.size };
}

if (typeof module !== "undefined")
  module.exports = { csv, exportRows, importBooks, relatedBooks };
