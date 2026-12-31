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
  // Preserve catalog order within each priority without sorting the catalog.
  const both = [],
    byAuthor = [],
    byTopic = [];
  const limit = 4;
  for (const candidate of books) {
    if (candidate.id === book.id) continue;
    const sameTopic =
      book.topic !== "General" && book.topic === candidate.topic;
    const sameAuthor = authors(candidate).some((name) => names.has(name));
    if (sameAuthor && sameTopic) both.push(candidate);
    else if (sameAuthor && byAuthor.length < limit) byAuthor.push(candidate);
    else if (sameTopic && byTopic.length < limit) byTopic.push(candidate);
    if (both.length === limit) break;
  }
  return [...both, ...byAuthor, ...byTopic].slice(0, limit);
}

if (typeof module !== "undefined") module.exports = { relatedBooks };
