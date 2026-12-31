const fs = require("node:fs");
const path = require("node:path");
const { registry, readCatalog } = require("./catalog.js");
const { indexBooks, searchIndex } = require("./library.js");
const { hash, write, read } = require("./cache.cjs");
const { enrich, cacheCovers } = require("./metadata.cjs");
const updateHistory = require("./history.cjs");
const request = require("./network.cjs");
const sync = require("./sync.cjs");
const { backup, recover } = require("./backup.cjs");
const { checkLocal } = require("./images.cjs");
process.chdir(path.join(__dirname, ".."));

async function prepareSite(books, options) {
  if (fs.existsSync("_site"))
    throw Error(
      "Move the previous _site output before building a fresh Pages folder.",
    );
  fs.mkdirSync("_site");
  fs.mkdirSync("_site/data");
  const files = [
    "index.html",
    "style",
    "assets/fav.jpg",
    "assets/fonts",
    "scripts/tools.js",
    "scripts/archive.js",
    "scripts/book.js",
    "scripts/library.js",
    "scripts/covers.js",
  ];
  for (const file of files)
    fs.cpSync(file, path.join("_site", file), { recursive: true });
  await cacheCovers(books, { ...options, output: "_site" });
  const records = indexBooks(books);
  if (records.length >= 200) {
    const version = hash(JSON.stringify(records));
    records[0].indexVersion = version;
    write("_site/data/search.json", {
      version,
      postings: searchIndex(records),
    });
  }
  write("_site/data/catalog.json", records);
}

function refreshLocal(books) {
  // Personal records never enter the public sync, link checker or Pages artifact.
  const local = fs.existsSync("local/books.json")
    ? readCatalog(require("../local/books.json"), {
        name: "Personal",
        url: "local",
      })
    : [];
  const ids = new Set(books.map((b) => b.id));
  if (local.some((b) => ids.has(b.id)))
    throw new Error("A personal ID conflicts with a public book.");
  if (local.some((book) => !book.title || !book.author))
    throw Error("Personal books need title and author for offline use.");
  const snapshot = "scripts/catalog.local.js";
  const json = JSON.stringify(indexBooks([...local, ...books]));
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
  if (process.argv[2] === "--recover") {
    const output = ".catalog-cache/recovered-" + Date.now();
    recover(process.argv[3] || "latest", ".catalog-cache", output);
    console.log("Recovered catalog in", output);
    return;
  }
  const sources = registry(require("../data/sources.json"));
  const options = {
    fetch: request,
    cacheDir: ".catalog-cache",
    check: process.argv.includes("--check-links"),
  };
  const books = await sync(sources, options);
  for (const book of books)
    if (book.coverUrl.startsWith("assets/")) checkLocal(book.coverUrl);
  await enrich(books, options);
  const path = options.cacheDir + "/added.json",
    added = read(path, {}),
    today = new Date().toISOString();
  if (!Object.keys(added).length) {
    for (const event of read(options.cacheDir + "/history.json", {}).events ||
      [])
      if (event.action === "added") added[event.id] ??= event.time;
  }
  for (const book of books) book.addedAt = added[book.id] ??= today;
  write(path, added);
  console.log(books.length + " public books.");
  if (process.argv.includes("--pages")) {
    await prepareSite(
      books.map((book) => ({ ...book })),
      options,
    );
    updateHistory(books, options.cacheDir);
  } else {
    const local = books.map((book) => ({ ...book }));
    const remote = local.filter((book) => !book.coverUrl.startsWith("assets/"));
    await cacheCovers(remote, {
      ...options,
      output: options.cacheDir + "/local",
    });
    for (const book of remote)
      if (book.coverUrl)
        book.coverUrl = options.cacheDir + "/local/" + book.coverUrl;
    refreshLocal(local);
  }
  backup(books, options.cacheDir);
}

build().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
