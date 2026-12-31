const linkStatus = {
  available: "Available at last check.",
  missing: "Link unavailable at last check.",
  unchecked: "Availability unverified.",
};

// Each book uses a normal document URL so links work from disk and on Pages.
function downloadRow(copy, index) {
  const row = $("#download-row").content.firstElementChild.cloneNode(true);
  const link = row.querySelector("a");
  const preview = row.querySelector(".preview");
  const host = new URL(copy.url).hostname;
  const name = copy.name === host ? host : copy.name + " · " + host;
  row.querySelector("strong").textContent = name;
  row.querySelector(".host span").textContent =
    copy.format +
    " · " +
    linkStatus[copy.status] +
    (copy.lastSuccess
      ? " Last available " + copy.lastSuccess.slice(0, 10)
      : "");
  link.href = copy.url;
  link.textContent = copy.format === "WEB" ? "Open link ↗" : "Download ↗";
  link.setAttribute(
    "aria-label",
    link.textContent +
      " " +
      copy.format +
      " from " +
      name +
      " (source " +
      (index + 1) +
      ")",
  );
  preview.hidden =
    !copy.preview || copy.format === "WEB" || copy.status === "missing";
  preview.textContent = copy.format === "EPUB" ? "Read EPUB" : "Preview PDF";
  preview.onclick = () => openReader(copy);
  return row;
}

function renderBook(book) {
  const main = $("main");
  main.replaceChildren($("#book-page").content.cloneNode(true));
  if (!book) {
    $(".book-overview").remove();
    $(".downloads").replaceChildren(document.createElement("h1"));
    $("h1").textContent = "Book not found";
    document.title = "Book not found · Nira’s Archive";
    return;
  }
  document.title = book.title + " · Nira’s Archive";
  $(".book-cover").append(jacket(book));
  $(".topic").textContent = book.topic;
  $("h1").textContent = book.title;
  $(".by").textContent = book.author;
  $(".summary").textContent = book.summary;
  $(".summary").hidden = !book.summary;
  const formats = [...new Set(book.copies.map((copy) => copy.format))].join(
    ", ",
  );
  for (const [label, value] of [
    ["Publisher", book.publisher],
    ["Year", book.year],
    ["ISBN", book.isbn],
    ["Format", formats],
  ]) {
    if (!value) continue;
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = value;
    $(".facts").append(dt, dd);
  }
  const button = $(".save-book");
  function update() {
    const selected = saved.has(book.id);
    button.setAttribute("aria-pressed", selected);
    button.textContent = selected ? "Remove from saved" : "Save book";
  }
  button.onclick = () => {
    toggleSaved(book.id);
    update();
  };
  update();
  $(".downloads ul").replaceChildren(...book.copies.map(downloadRow));
}
