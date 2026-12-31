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
  module.exports = { csv, exportRows, importBooks };

function bindTransfers() {
  const menu = $(".transfers");
  function closeMenu() {
    menu.open = false;
    menu.querySelector("summary").focus();
  }
  document.addEventListener("click", (event) => {
    if (!menu.contains(event.target)) menu.open = false;
  });
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });
  menu.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget))
      menu.open = false;
  });
  for (const type of ["json", "csv"])
    $("#" + type).onclick = () => {
      exportBooks(results, type);
      closeMenu();
    };
  $("#import").onclick = () => {
    closeMenu();
    $("#import-file").click();
  };
  $("#import-file").onchange = importSaved;
}
async function importSaved(event) {
  const picker = event.target;
  const importButton = $("#import");
  const file = picker.files[0];
  if (!file) return;
  picker.value = "";
  const status = $("#import-status");
  if (file.size > 16 * 1024 * 1024) {
    status.textContent = "Choose a JSON or CSV export up to 16 MiB.";
    return;
  }
  importButton.disabled = true;
  let match;
  try {
    const type = file.name.split(".").pop().toLowerCase();
    match = importBooks(await file.text(), type, books);
  } catch {
    status.textContent =
      "Couldn’t read this file. Choose a JSON or CSV export from Nira’s Archive.";
    return;
  } finally {
    importButton.disabled = false;
  }
  const { ids, unmatched } = match;
  if (!ids.size) {
    status.textContent = unmatched
      ? "No matching books in this catalog."
      : "This export contains no books.";
    return;
  }
  const before = saved.size;
  for (const id of ids) {
    if (!saved.has(id)) cards.delete(id);
    saved.add(id);
  }
  const added = saved.size - before;
  const stored = persist();
  reset(true);
  const messages = [];
  if (added)
    messages.push(added + (added === 1 ? " book added." : " books added."));
  if (ids.size > added) messages.push(ids.size - added + " already saved.");
  if (unmatched) messages.push(unmatched + " not found in this catalog.");
  if (!stored) messages.push("Saved for this session only.");
  status.textContent = messages.join(" ");
}
