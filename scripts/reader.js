const linkStatus = {
  available: "Available at last check.",
  missing: "Link unavailable at last check.",
  unchecked: "Availability unverified.",
};

function showDetails(book) {
  const dialog = document.querySelector("#detail");
  const picker = dialog.querySelector("#source-picker");
  const link = dialog.querySelector("a");
  const preview = dialog.querySelector(".preview");
  dialog.querySelector("h2").textContent = book.title;
  dialog.querySelector(".by").textContent = book.author;
  dialog.querySelector(".summary").textContent = book.summary;
  picker.replaceChildren(
    ...book.copies.map(
      (copy, i) =>
        new Option(i + 1 + ". " + copy.name + " · " + copy.format, i),
    ),
  );
  picker.hidden = book.copies.length === 1;

  function selectCopy() {
    const copy = book.copies[picker.selectedIndex];
    dialog.querySelector("small").textContent =
      book.topic + " · " + copy.format;
    dialog.querySelector("#source-name").textContent = [
      ...new Set([copy.name, new URL(copy.url).hostname]),
    ].join(" · ");
    dialog.querySelector(".notice").textContent = linkStatus[copy.status] || "";
    link.href = copy.url;
    link.textContent = copy.format === "WEB" ? "Open link ↗" : "Downloads ↗";
    preview.hidden =
      !copy.preview || copy.format === "WEB" || copy.status === "missing";
    preview.textContent =
      copy.format === "EPUB" ? "Read EPUB text" : "Preview PDF";
    preview.onclick = () => openReader(copy);
  }
  picker.onchange = selectCopy;
  selectCopy();
  dialog.showModal();
}

// The ZIP library is only needed on the first EPUB preview.
let zipReady;
function loadZip() {
  if (!zipReady) {
    zipReady = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "scripts/vendor/fflate.js";
      script.onload = resolve;
      script.onerror = () => {
        zipReady = undefined;
        reject(new Error("Could not load the EPUB reader."));
      };
      document.head.append(script);
    });
  }
  return zipReady;
}
// Render EPUB text as plain DOM text. Never inject contributor HTML, scripts or styles.
const reader = document.querySelector("#reader");
const frame = reader.querySelector("iframe");
const page = reader.querySelector(".chapter");
const chapters = reader.querySelector("select");
let active;

function parseXml(bytes) {
  const xml = new DOMParser().parseFromString(
    new TextDecoder().decode(bytes),
    "application/xml",
  );
  if (xml.querySelector("parsererror")) throw new Error("Invalid EPUB markup.");
  return xml;
}

function showEpub(bytes) {
  let total = 0;
  const files = fflate.unzipSync(bytes, {
    filter(entry) {
      if (!/\.(xml|opf|x?html?)$/i.test(entry.name)) return false;
      total += entry.originalSize;
      if (total > 32 * 1024 * 1024) throw new Error("Book text too large.");
      return true;
    },
  });
  const root = parseXml(files["META-INF/container.xml"])
    .querySelector("rootfile")
    .getAttribute("full-path");
  const pkg = parseXml(files[root]);
  const paths = new Map(
    [...pkg.querySelectorAll("manifest item")].map((item) => [
      item.id,
      decodeURIComponent(
        new URL(
          item.getAttribute("href"),
          "https://book.invalid/" + root,
        ).pathname.slice(1),
      ),
    ]),
  );
  const spine = [...pkg.querySelectorAll("spine itemref")]
    .map((item) => paths.get(item.getAttribute("idref")))
    .filter((path) => files[path]);
  if (!spine.length) throw new Error("No readable chapters.");
  chapters.replaceChildren(
    ...spine.map(
      (_, i) => new Option("Section " + (i + 1) + " of " + spine.length, i),
    ),
  );
  chapters.hidden = false;
  function renderSection() {
    try {
      const xml = parseXml(files[spine[chapters.selectedIndex]]);
      const body = xml.querySelector("body");
      body
        .querySelectorAll("script,style,iframe,object")
        .forEach((node) => node.remove());
      body
        .querySelectorAll("br,p,h1,h2,h3,h4,h5,li,pre,tr,div")
        .forEach((node) => node.after("\n\n"));
      page.textContent =
        body.textContent.trim() ||
        "This section has no text. Choose another section.";
    } catch {
      page.textContent =
        "Cannot show this section. Try another section or open the source.";
    }
    page.scrollTop = 0;
  }
  chapters.onchange = renderSection;
  renderSection();
}

async function openReader(copy) {
  const link = reader.querySelector("a");
  link.href = copy.url;
  const pdf = copy.format === "PDF";
  frame.hidden = !pdf;
  page.hidden = pdf;
  reader.showModal();
  if (pdf) {
    frame.src = copy.url;
    return;
  }
  page.textContent = "Loading EPUB…";
  const controller = new AbortController();
  active = controller;
  try {
    await loadZip();
    const response = await fetch(copy.url, {
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error();
    const chunks = [];
    let size = 0;
    const stream = response.body.getReader();
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.length;
      if (size > 64 * 1024 * 1024) {
        await stream.cancel();
        throw new Error();
      }
      chunks.push(value);
    }
    const buffer = await new Blob(chunks).arrayBuffer();
    if (!controller.signal.aborted) showEpub(new Uint8Array(buffer));
  } catch {
    if (!controller.signal.aborted)
      page.textContent =
        "Preview unavailable. Open the source to read this EPUB with your own reader.";
  }
}
reader.onclose = () => {
  active?.abort();
  frame.removeAttribute("src");
  chapters.onchange = null;
  chapters.hidden = true;
  chapters.replaceChildren();
  page.textContent = "";
};
