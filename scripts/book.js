const linkStatus = {
  page: "Sharing page responded. File access unverified.",
  blocked: "Blocked by link policy.",
  available: "Link responded at last check.",
  denied: "Host denied the check. Access may require sign-in.",
  temporary: "Host temporarily unavailable.",
  missing: "Link unavailable at last check.",
  unchecked: "Availability unverified.",
};

// Each book uses a normal document URL so links work from disk and on Pages.
function downloadRow(copy, index, book) {
  const row = $("#download-row").content.firstElementChild.cloneNode(true);
  const link = row.querySelector("a.primary");
  const host = new URL(copy.url).hostname;
  const name = copy.name === host ? host : copy.name + " · " + host;
  row.querySelector("strong").textContent = name;
  const note = row.querySelector(".host span");
  note.textContent =
    copy.format +
    " · " +
    linkStatus[copy.status] +
    (copy.lastSuccess ? " Last success " + copy.lastSuccess.slice(0, 10) : "");
  link.href = copy.url;
  link.textContent = copy.format === "WEB" ? "Open link" : "Download";
  link.setAttribute(
    "aria-label",
    `${link.textContent} ${copy.format} from ${name} (source ${index + 1})`,
  );

  // Omit the full URL and any private query parameters from public reports.
  const report = row.querySelector(".report");
  const params = new URLSearchParams({
    title: "Link report · " + book.id,
    body: [
      "Book: " + book.title + " (" + book.id + ")",
      "Source: " + (index + 1) + " · " + host,
      "Reason: broken / suspicious / incorrect edition / rights concern or removal",
      "Details (omit private links and credentials):",
    ].join("\n"),
  });
  report.href =
    "https://github.com/nira-community/archive/issues/new?" + params;
  report.setAttribute(
    "aria-label",
    "Report source " + (index + 1) + " on " + host,
  );
  note.dataset.status = copy.status;
  if (copy.size)
    note.prepend(
      (copy.size / 1048576).toLocaleString(undefined, {
        maximumFractionDigits: 2,
      }) + " MiB · ",
    );
  if (copy.checkedAt && Date.now() - Date.parse(copy.checkedAt) > 7 * 86400000)
    note.append(" Check overdue.");
  if (copy.status === "blocked") link.remove();
  else if (copy.sha256)
    row.querySelector(".host").append(checksumControl(copy.sha256));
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
  document.title = book.title + " by " + book.author + " · Nira’s Archive";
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
    ["Language", book.language],
    ["Added", book.addedAt?.slice(0, 10)],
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
  bookTools(book, books);
  $(".contribute-links").hidden = !!book.personal;
  const contribute =
    "./index.html?contribute&target=" + encodeURIComponent(book.id);
  $("#add-mirror").href = contribute + "&kind=mirror";
  $("#fix-book").href = contribute + "&kind=correction";
  $(".downloads ul").replaceChildren(
    ...book.copies.map((copy, i) => downloadRow(copy, i, book)),
  );
}
