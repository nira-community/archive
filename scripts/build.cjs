const fs = require("node:fs");
const path = require("node:path");
const { registry, readCatalog } = require("./catalog.js");
const sync = require("./sync.cjs");
process.chdir(path.join(__dirname, ".."));

function prepareSite(books) {
  fs.mkdirSync("_site");
  fs.mkdirSync("_site/data");
  const files = [
    "index.html",
    "style",
    "assets",
    "scripts/archive.js",
    "scripts/library.js",
    "scripts/covers.js",
    "scripts/reader.js",
    "scripts/vendor",
  ];
  for (const file of files) fs.cpSync(file, path.join("_site", file), { recursive: true });
  fs.writeFileSync("_site/data/catalog.json", JSON.stringify(books));
}

function refreshLocal(books) {
  // Personal records never enter the public sync, link checker or Pages artifact.
  const local = fs.existsSync("local/books.json")
    ? readCatalog(require("../local/books.json"), { name: "Personal", url: "local" })
    : [];
  const ids = new Set(books.map((b) => b.id));
  if (local.some((b) => ids.has(b.id)))
    throw new Error("A personal ID conflicts with a public book.");
  const snapshot = "scripts/catalog.local.js";
  const json = JSON.stringify([...local, ...books]);
  fs.writeFileSync(
    snapshot + ".tmp",
    "// Generated locally. Never publish.\nwindow.localBooks = JSON.parse(" +
      JSON.stringify(json) +
      ");\n",
  );
  fs.renameSync(snapshot + ".tmp", snapshot);
  console.log(local.length + " personal books.");
}

async function build() {
  const sources = registry(require("../data/sources.json"));
  const books = await sync(sources, { check: process.argv.includes("--check-links") });
  console.log(books.length + " public books.");
  if (process.argv.includes("--pages")) prepareSite(books);
  else refreshLocal(books);
}

build().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
