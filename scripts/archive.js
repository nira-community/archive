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
  Object.assign(state, JSON.parse(localStorage.getItem(key)));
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
const accessLabel = (book) => {
  const access = book.access === "restricted" ? "Restricted" : "Open access";
  return book.format ? book.format + " · " + access : access;
};
function populateTopics() {
  for (const name of [...new Set(books.map((b) => b.topic))].sort())
    topic.add(new Option(name, name));
}

function details(book) {
  const dialog = $("#detail");
  const restricted = book.access === "restricted";
  const link = dialog.querySelector("a");
  const url = book.driveId
    ? "https://drive.google.com/file/d/" + encodeURIComponent(book.driveId)
    : null;
  dialog.querySelector("small").textContent = book.topic + " · " + accessLabel(book);
  dialog.querySelector("h2").textContent = book.title;
  dialog.querySelector(".by").textContent = book.author;
  dialog.querySelector(".summary").textContent = book.summary;
  dialog.querySelector(".notice").textContent = restricted
    ? "Sign in with an approved Google account or request access in Drive."
    : "";
  const suffix = book.resourceKey ? "?resourcekey=" + encodeURIComponent(book.resourceKey) : "";
  link.href = url ? url + "/view" + suffix : book.url;
  link.textContent = restricted
    ? "Open or request access ↗"
    : url
      ? "Open in Drive ↗"
      : "Read online ↗";
  if (url && book.format === "EPUB") {
    dialog.querySelector(".notice").textContent +=
      " Open the file in Drive and use an EPUB reader to read it.";
  }
  const preview = dialog.querySelector(".preview");
  preview.hidden = !url || (book.format && book.format !== "PDF");
  preview.onclick = () => {
    $("#reader a").href = link.href;
    $("iframe").src = url + "/preview" + suffix;
    $("#reader").showModal();
  };
  dialog.showModal();
}

function card(book) {
  if (cards.has(book.id)) return cards.get(book.id);
  const item = document.createElement("article");
  item.innerHTML =
    '<button class="book"><span class="meta"><strong></strong><span class="author"></span><small></small></span></button><button class="icon bookmark"></button>';
  const button = item.querySelector(".book");
  button.prepend(jacket(book));
  button.onclick = () => details(book);
  item.querySelector("strong").textContent = book.title;
  item.querySelector(".author").textContent = book.author;
  const label = item.querySelector("small");
  label.className = book.access;
  label.textContent = accessLabel(book);
  const bookmark = item.querySelector(".bookmark");
  const saved = state.saved.includes(book.id);
  bookmark.innerHTML = icon("save");
  bookmark.setAttribute("aria-label", (saved ? "Unsave " : "Save ") + book.title);
  bookmark.setAttribute("aria-pressed", saved);
  bookmark.onclick = () => {
    state.saved = saved ? state.saved.filter((id) => id !== book.id) : [...state.saved, book.id];
    cards.delete(book.id);
    const index = [...$("#shelf").children].indexOf(item);
    render();
    persist();
    const buttons = document.querySelectorAll(".bookmark");
    (buttons[index] || buttons[index - 1] || $("#empty button")).focus({ preventScroll: true });
  };
  cards.set(book.id, item);
  return item;
}

function render() {
  const terms = search.value.trim().toLowerCase().split(/\s+/);
  const results = books.filter((book) => {
    return (
      (!savedOnly || state.saved.includes(book.id)) &&
      (!access || book.access === access) &&
      (!topic.value || topic.value === book.topic) &&
      terms.every((term) => book.searchText.includes(term))
    );
  });
  if (sort.value) results.sort((a, b) => a[sort.value].localeCompare(b[sort.value]));
  $("h1").textContent = savedOnly ? "Saved books" : "Programming books";
  $("#library").setAttribute("aria-pressed", !savedOnly);
  $("#saved").setAttribute("aria-pressed", savedOnly);
  $("#grid").setAttribute("aria-pressed", !state.list);
  $("#list").setAttribute("aria-pressed", state.list);
  document
    .querySelectorAll("[data-access]")
    .forEach((el) => el.setAttribute("aria-pressed", el.dataset.access === access));
  $("#shelf").classList.toggle("list", state.list);
  $("#shelf").replaceChildren(...results.map(card));
  $("#count").textContent = results.length + (results.length === 1 ? " book" : " books");
  $("#empty").hidden = !!results.length;
  const noSaved = savedOnly && !state.saved.length;
  const noPrivate = access === "restricted" && !books.some((b) => b.access === access);
  $("#empty h2").textContent = noSaved
    ? "No saved books yet"
    : noPrivate
      ? "No restricted books yet"
      : "No matches";
  $("#empty p").textContent = noSaved
    ? "Use the bookmark beside a title to save it here."
    : noPrivate
      ? "Books shared with specific Google accounts will appear here."
      : "Try a different search or clear your filters.";
}
function reset(saved) {
  savedOnly = saved;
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
$("#reader").onclose = () => $("iframe").removeAttribute("src");
document
  .querySelectorAll(".close")
  .forEach((button) => (button.onclick = () => button.closest("dialog").close()));
document.querySelectorAll("[data-access]").forEach(
  (button) =>
    (button.onclick = () => {
      access = button.dataset.access;
      render();
    }),
);
for (const id of ["grid", "list"])
  $("#" + id).onclick = () => {
    state.list = id === "list";
    $("#shelf").classList.toggle("list", state.list);
    $("#grid").setAttribute("aria-pressed", !state.list);
    $("#list").setAttribute("aria-pressed", state.list);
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
    script.src = "local/catalog.js";
    script.onload = () => resolve(window.localBooks);
    script.onerror = () => reject(new Error("Run Open Archive.cmd to prepare the local catalog."));
    document.head.append(script);
  });
}

async function start() {
  theme();
  try {
    let records;
    if (location.protocol === "file:") {
      records = await localSnapshot();
    } else {
      const response = await fetch("data/books.json", { cache: "no-cache" });
      if (!response.ok)
        throw new Error("Could not load data/books.json (" + response.status + ").");
      records = await response.json();
    }
    books = readCatalog(records);
    populateTopics();
    render();
  } catch (error) {
    $("#catalog-error").textContent = "Catalog unavailable. " + error.message;
    $("#catalog-error").hidden = false;
  }
}
start();
