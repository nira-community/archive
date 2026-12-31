const $ = (selector) => document.querySelector(selector);
const icons = {
  transfer: "M7 20V4m-4 4 4-4 4 4m6-4v16m-4-4 4 4 4-4",
  search: "M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  list: "M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12",
  save: "M5 3h14v18l-7-5-7 5z",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  moon: "M20 15A9 9 0 0 1 9 3a9.4 9.4 0 1 0 11 12Z",
};
const icon = (name) =>
  `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));

const params = new URLSearchParams(location.search);
const bookId = document.body.dataset.book ?? params.get("book");
const guide =
  bookId === null && ["about", "contribute"].find((name) => params.has(name));
const heading = $("h1");
const libraryTitle = heading.textContent;
const key = "nira.archive.v1";
let snapshot;
let state = { saved: [], light: false, list: false };
try {
  snapshot = localStorage.getItem(key);
  const stored = JSON.parse(snapshot);
  if (Array.isArray(stored?.saved)) state = stored;
} catch {}
const saved = new Set(state.saved);
function toggleSaved(id) {
  if (!saved.delete(id)) saved.add(id);
  persist();
}
function persist() {
  try {
    snapshot = JSON.stringify({ ...state, saved: [...saved] });
    localStorage.setItem(key, snapshot);
    return true;
  } catch {
    if ($("#count")) $("#count").textContent = "Session only";
    return false;
  }
}
function theme() {
  document.body.classList.toggle("light", state.light);
  $("#theme").innerHTML = icon(state.light ? "moon" : "sun");
  $("#theme").setAttribute("aria-pressed", state.light);
}
let books = [];
const cards = new Map();
let savedOnly = false;
const search = $('input[type="search"]'),
  topic = $("#topic"),
  sort = $("#sort");
function populateTopics() {
  for (const name of [...new Set(books.map((book) => book.topic))].sort())
    topic.add(new Option(name, name));
}

function card(book) {
  if (cards.has(book.id)) return cards.get(book.id);
  const item = $("#book-card").content.firstElementChild.cloneNode(true);
  const button = item.querySelector(".book");
  button.prepend(jacket(book));
  button.href = bookPath(book.id);
  item.querySelector("strong").textContent = book.title;
  item.querySelector(".author").textContent = book.author;
  const label = item.querySelector("small");
  const formats = [...new Set(book.copies.map((copy) => copy.format))].join(
    " / ",
  );
  label.textContent =
    formats +
    " · " +
    (book.copies.length > 1
      ? book.copies.length + " sources"
      : book.copies[0].name);
  const bookmark = item.querySelector(".bookmark");
  bookmark.innerHTML = icon("save");
  function updateBookmark() {
    const selected = saved.has(book.id);
    bookmark.setAttribute(
      "aria-label",
      (selected ? "Unsave " : "Save ") + book.title,
    );
    bookmark.setAttribute("aria-pressed", selected);
  }
  updateBookmark();
  bookmark.onclick = () => {
    toggleSaved(book.id);
    updateBookmark();
    if (savedOnly) {
      const index = Array.prototype.indexOf.call(shelf.children, item);
      render(index + 1);
      const next = shelf.children[index] || shelf.lastElementChild;
      (next?.querySelector(".bookmark") || $("#empty button")).focus();
    }
  };
  cards.set(book.id, item);
  return item;
}

function setView(list) {
  state.list = list;
  $("#shelf").classList.toggle("list", list);
  $("#grid").setAttribute("aria-pressed", !list);
  $("#list").setAttribute("aria-pressed", list);
}

// Keep the initial DOM bounded even when contributors add large collections.
const pageSize = 48;
let results = [];
const shelf = $("#shelf");
const more = $("#more");

function appendBooks() {
  const start = shelf.childElementCount;
  shelf.append(...results.slice(start, start + pageSize).map(card));
  more.hidden = shelf.childElementCount >= results.length;
}
function showMore() {
  const start = shelf.childElementCount;
  appendBooks();
  shelf.children[start]?.querySelector(".book").focus({ preventScroll: true });
}

function render(keep = 0) {
  $("#import-status").textContent = "";
  results = findBooks(books, {
    query: search.value,
    topic: topic.value,
    sort: sort.value,
    saved: savedOnly ? saved : null,
  });
  $("#json").disabled = $("#csv").disabled = !results.length;
  $("#export-label").textContent =
    (savedOnly ? "Export saved books" : "Export results") +
    " (" +
    results.length +
    ")";
  shelf.replaceChildren();
  do {
    appendBooks();
  } while (!more.hidden && shelf.childElementCount < keep);
  $("#count").textContent =
    results.length + (results.length === 1 ? " book" : " books");
  $("#empty").hidden = results.length > 0;
  if (results.length) return;
  if (!books.length) {
    $("#empty h2").textContent = "No books yet";
    $("#empty p").textContent =
      "Books will appear here when contributors add them.";
    $("#empty button").hidden = true;
    return;
  }
  const noSaved = savedOnly && !books.some((book) => saved.has(book.id));
  $("#empty h2").textContent = noSaved ? "No saved books yet" : "No matches";
  $("#empty p").textContent = noSaved
    ? "Bookmark a title or import a JSON or CSV export to restore saved books."
    : "Try a different search or choose another topic.";
}

function reset(savedView) {
  if (bookId !== null || guide) {
    location.href = savedView ? "./index.html?saved" : "./index.html";
    return;
  }
  savedOnly = savedView;
  heading.textContent = savedOnly ? "Saved Books" : libraryTitle;
  $("#library").setAttribute("aria-pressed", !savedOnly);
  $("#saved").setAttribute("aria-pressed", savedOnly);
  search.value = topic.value = sort.value = "";
  render();
}
$("#theme").onclick = () => {
  state.light = !state.light;
  theme();
  persist();
};
$("#library").onclick = () => reset(false);
$("#saved").onclick = () => reset(true);
function bindShelf() {
  more.onclick = showMore;
  $("#empty button").onclick = () => reset(false);
  for (const id of ["grid", "list"])
    $("#" + id).onclick = () => {
      setView(id === "list");
      persist();
    };
  search.oninput = () => render();
  for (const select of document.querySelectorAll("select"))
    select.onchange = () => render();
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
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && event.target === search) {
    search.value = "";
    render();
  }
  if (
    event.target.closest?.(".book") &&
    ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(event.key)
  ) {
    const links = [...shelf.querySelectorAll(".book")],
      i = links.indexOf(event.target.closest(".book"));
    const top = links[0].getBoundingClientRect().top;
    const width = links.findIndex(
      (link) => link.getBoundingClientRect().top !== top,
    );
    const columns = width < 0 ? links.length : width;
    const delta = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowDown: columns,
      ArrowUp: -columns,
    };
    event.preventDefault();
    links[i + delta[event.key]]?.focus();
  }
  if (
    bookId === null &&
    !guide &&
    event.key === "/" &&
    event.target !== search &&
    !event.ctrlKey &&
    !event.metaKey
  ) {
    event.preventDefault();
    search.focus();
  }
});
async function start() {
  theme();
  if (guide) {
    document.title =
      (guide === "about" ? "About" : "Contribute") + " · Nira’s Archive";
    $("#library").setAttribute("aria-pressed", "false");
    $("#" + guide).setAttribute("aria-current", "page");
    $("main").replaceChildren($("#" + guide + "-page").content.cloneNode(true));
    if (guide === "contribute") {
      try {
        books = await loadLibrary();
      } catch {
        $("#proposal-error").textContent =
          "Catalog unavailable. Reload to check editions or use the advanced guide.";
        return;
      }
      setupContribution(
        books.filter((book) => !book.personal),
        params,
      );
    }
    return;
  }
  if (bookId !== null && !document.body.dataset.book) $("main").hidden = true;
  try {
    books = await loadLibrary();
    if (bookId !== null) {
      $("#library").setAttribute("aria-pressed", "false");
      renderBook(books.find((book) => book.id === bookId));
      return;
    }
    bindShelf();
    setView(state.list);
    populateTopics();
    $("#import").disabled = !books.length;
    if (params.has("saved")) reset(true);
    else render();
  } catch (error) {
    const message = document.createElement("p");
    message.setAttribute("role", "alert");
    if (document.body.dataset.book) $("main").append(message);
    else $("main").replaceChildren(message);
    message.textContent = "Catalog unavailable. " + error.message;
    const retry = document.createElement("button");
    retry.textContent = "Try again";
    retry.className = "primary";
    retry.onclick = () => location.reload();
    message.after(retry);
  } finally {
    $("main").hidden = false;
  }
}
start();

// Refresh cached pages after a bookmark or theme change on another page.
window.addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  try {
    if (localStorage.getItem(key) !== snapshot) location.reload();
  } catch {}
});
