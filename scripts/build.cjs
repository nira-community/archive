const fs = require("node:fs");
const path = require("node:path");
const { registry, readCatalog } = require("./catalog.js");
const { write, read } = require("./cache.cjs");
const { enrich, cacheCovers } = require("./metadata.cjs");
const updateHistory = require("./history.cjs");
const request = require("./network.cjs");
const sync = require("./sync.cjs");
const { backup, recover } = require("./backup.cjs");
const { checkLocal } = require("./images.cjs");
const publishPages = require("./pages.cjs");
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
    "scripts/transfers.js",
    "scripts/open-library.js",
    "scripts/archive.js",
    "scripts/book.js",
    "scripts/validation.js",
    "scripts/contribute.js",
    "scripts/library.js",
    "scripts/covers.js",
  ];
  for (const file of files)
    fs.cpSync(file, path.join("_site", file), { recursive: true });
  await cacheCovers(books, { ...options, output: "_site" });
  write("_site/data/catalog.json", books);
  publishPages("_site", books);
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
  for (const book of local) book.personal = true;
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
  const addedFile = options.cacheDir + "/added.json",
    added = read(addedFile, {}),
    today = new Date().toISOString();
  if (!Object.keys(added).length) {
    for (const event of read(options.cacheDir + "/history.json", {}).events ||
      [])
      if (event.action === "added") added[event.id] ??= event.time;
  }
  for (const book of books) book.addedAt = added[book.id] ??= today;
  write(addedFile, added);
  console.log(books.length + " public books.");
  // Cover caching rewrites paths. Keep the source URLs for history and backup.
  const output = books.map((book) => ({ ...book }));
  if (process.argv.includes("--pages")) {
    await prepareSite(output, options);
    updateHistory(books, options.cacheDir);
  } else {
    const remote = output.filter(
      (book) => !book.coverUrl.startsWith("assets/"),
    );
    await cacheCovers(remote, {
      ...options,
      output: options.cacheDir + "/local",
    });
    for (const book of remote)
      if (book.coverUrl)
        book.coverUrl = options.cacheDir + "/local/" + book.coverUrl;
    refreshLocal(output);
  }
  backup(books, options.cacheDir);
}

build().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
