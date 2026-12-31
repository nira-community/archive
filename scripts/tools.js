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

function bookTools(book, books) {
  const url = new URL(
    "./index.html",
    location.protocol === "file:"
      ? "https://nira-community.github.io/archive/"
      : location.href,
  );
  url.searchParams.set("book", book.id);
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
    a.href = "./index.html?book=" + encodeURIComponent(match.id);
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
if (typeof module !== "undefined")
  module.exports = { csv, exportRows, relatedBooks };
