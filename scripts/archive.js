const $ = (selector) => document.querySelector(selector);
const icons = {
  search: "M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  list: "M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12",
  save: "M5 3h14v18l-7-5-7 5z",
  close: "M5 5l14 14M19 5L5 19",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  moon: "M20 15A9 9 0 0 1 9 3a9.4 9.4 0 1 0 11 12Z",
};
const icon = (name) =>
  `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));

const key = "nira.archive.v1";
let state = { saved: [], light: false, list: false };
try {
  const stored = JSON.parse(localStorage.getItem(key));
  if (Array.isArray(stored?.saved)) state = stored;
} catch {}
function persist() {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    $("#count").textContent = "Session only";
  }
}
function theme() {
  document.body.classList.toggle("light", state.light);
  $("#theme").innerHTML = icon(state.light ? "moon" : "sun");
  $("#theme").setAttribute("aria-pressed", state.light);
}
let books = [];
const cards = new Map();
let savedOnly = false,
  access = "";
const search = $("input"),
  topic = $("#topic"),
  sort = $("#sort");
function matchingCopies(book) {
  return book.copies.filter((copy) => !access || copy.access === access);
}

function accessLabel(copy) {
  return copy.format + " · " + (copy.access === "restricted" ? "Restricted" : "Open access");
}

function populateTopics() {
  for (const name of [...new Set(books.map((b) => b.topic))].sort())
    topic.add(new Option(name, name));
}

function details(book) {
  const dialog = $("#detail");
  const copies = matchingCopies(book);
  const link = dialog.querySelector("a");
  const preview = dialog.querySelector(".preview");
  const picker = $("#source-picker");
  dialog.querySelector("h2").textContent = book.title;
  dialog.querySelector(".by").textContent = book.author;
  dialog.querySelector(".summary").textContent = book.summary;
  picker.replaceChildren(
    ...copies.map((copy, i) => new Option(copy.name + " · " + copy.format, i)),
  );
  picker.hidden = copies.length === 1;

  function selectCopy() {
    const copy = copies[picker.selectedIndex];
    dialog.querySelector("small").textContent = book.topic + " · " + accessLabel(copy);
    $("#source-name").textContent = copy.name + " · " + new URL(copy.url).hostname;
    const notes = [];
    if (copy.status === "unchecked" && copy.access === "open")
      notes.push("Availability unverified.");
    if (copy.status === "missing") notes.push("Link unavailable at last check.");
    if (copy.status === "available") notes.push("Available at last check.");
    if (copy.access === "restricted") notes.push("Sign in or request permission at the source.");
    dialog.querySelector(".notice").textContent = notes.join(" ");
    link.href = copy.url;
    link.textContent = copy.format === "WEB" ? "Read online ↗" : "Open source ↗";
    preview.hidden =
      !copy.preview ||
      copy.format === "WEB" ||
      copy.access === "restricted" ||
      copy.status === "missing";
    preview.textContent = copy.format === "EPUB" ? "Read EPUB text" : "Preview PDF";
    preview.onclick = () => openReader(copy);
  }
  picker.onchange = selectCopy;
  selectCopy();
  dialog.showModal();
}
function card(book) {
  if (cards.has(book.id)) return cards.get(book.id);
  const item = $("#book-card").content.firstElementChild.cloneNode(true);
  const button = item.querySelector(".book");
  button.prepend(jacket(book));
  button.onclick = () => details(book);
  item.querySelector("strong").textContent = book.title;
  item.querySelector(".author").textContent = book.author;
  const label = item.querySelector("small");
  const copies = matchingCopies(book);
  label.className = copies[0].access;
  label.textContent = copies.length > 1 ? copies.length + " sources" : accessLabel(copies[0]);
  const bookmark = item.querySelector(".bookmark");
  bookmark.innerHTML = icon("save");
  function updateBookmark() {
    const saved = state.saved.includes(book.id);
    bookmark.setAttribute("aria-label", (saved ? "Unsave " : "Save ") + book.title);
    bookmark.setAttribute("aria-pressed", saved);
  }
  updateBookmark();
  bookmark.onclick = () => {
    const index = state.saved.indexOf(book.id);
    if (index < 0) state.saved.push(book.id);
    else state.saved.splice(index, 1);
    persist();
    updateBookmark();
    if (savedOnly) {
      const next = item.nextElementSibling || item.previousElementSibling;
      render();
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

function render() {
  const terms = search.value.trim().toLowerCase().split(/\s+/);
  const results = books.filter((book) => {
    return (
      (!savedOnly || state.saved.includes(book.id)) &&
      (!topic.value || topic.value === book.topic) &&
      matchingCopies(book).some((copy) =>
        terms.every((term) => book.searchText.includes(term) || copy.searchText.includes(term)),
      )
    );
  });
  if (sort.value) results.sort((a, b) => a[sort.value].localeCompare(b[sort.value]));
  $("h1").textContent = savedOnly ? "Saved books" : "Programming books";
  $("#library").setAttribute("aria-pressed", !savedOnly);
  $("#saved").setAttribute("aria-pressed", savedOnly);
  document
    .querySelectorAll("[data-access]")
    .forEach((el) => el.setAttribute("aria-pressed", el.dataset.access === access));
  $("#shelf").replaceChildren(...results.map(card));
  $("#count").textContent = results.length + (results.length === 1 ? " book" : " books");
  $("#empty").hidden = !!results.length;
  const noSaved = savedOnly && !books.some((book) => state.saved.includes(book.id));
  const noPrivate = access === "restricted" && !books.some((b) => matchingCopies(b).length);
  $("#empty h2").textContent = noSaved
    ? "No saved books yet"
    : noPrivate
      ? "No restricted books yet"
      : "No matches";
  $("#empty p").textContent = noSaved
    ? "Use the bookmark beside a title to save it here."
    : noPrivate
      ? "Books requiring permission from the host will appear here."
      : "Try a different search or clear your filters.";
}
function reset(saved) {
  savedOnly = saved;
  if (access) cards.clear();
  search.value = topic.value = access = "";
  render();
}
$("#theme").onclick = () => {
  state.light = !state.light;
  theme();
  persist();
};
$("#library").onclick = $("#empty button").onclick = () => reset(false);
$("#saved").onclick = () => reset(true);
$("#about").onclick = () => $("#info").showModal();

document
  .querySelectorAll(".close")
  .forEach((button) => (button.onclick = () => button.closest("dialog").close()));
document.querySelectorAll("[data-access]").forEach(
  (button) =>
    (button.onclick = () => {
      cards.clear();
      access = button.dataset.access;
      render();
    }),
);
for (const id of ["grid", "list"])
  $("#" + id).onclick = () => {
    setView(id === "list");
    persist();
  };
search.oninput = topic.onchange = sort.onchange = render;
document.addEventListener("keydown", (event) => {
  if (
    event.key === "/" &&
    !$("dialog[open]") &&
    event.target !== search &&
    !event.ctrlKey &&
    !event.metaKey
  ) {
    event.preventDefault();
    search.focus();
  }
});
function localSnapshot() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "scripts/catalog.local.js";
    script.onload = () => resolve(window.localBooks);
    script.onerror = () => reject(new Error("Run node scripts/build.cjs to prepare the local catalog."));
    document.head.append(script);
  });
}

async function start() {
  theme();
  setView(state.list);
  try {
    let records;
    if (location.protocol === "file:") {
      records = await localSnapshot();
    } else {
      const response = await fetch("data/catalog.json", { cache: "no-cache" });
      if (!response.ok)
        throw new Error("Could not load data/catalog.json (" + response.status + ").");
      records = await response.json();
    }
    books = records;
    for (const book of books) {
      for (const copy of book.copies) {
        copy.searchText = [copy.name, copy.format, new URL(copy.url).hostname]
          .join(" ")
          .toLowerCase();
      }
      book.searchText = [book.title, book.author, book.topic, book.summary, book.isbn]
        .join(" ")
        .toLowerCase();
    }
    populateTopics();
    render();
  } catch (error) {
    $("#catalog-error").textContent = "Catalog unavailable. " + error.message;
    $("#catalog-error").hidden = false;
  }
}
start();
