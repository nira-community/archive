const fs = require("node:fs");
const { registry, readCatalog, merge } = require("./catalog.js");
const { enrich } = require("./metadata.cjs");
const sync = require("./sync.cjs");
const fetch = require("./network.cjs");
process.chdir(require("node:path").join(__dirname, ".."));

async function validate() {
  const sources = registry(require("../data/sources.json"));
  const raw = require("../data/books.json");
  if (fs.statSync("data/books.json").size > 2000000)
    throw Error("Local catalog exceeds 2 MB.");
  const books = merge(readCatalog(raw, { name: "Local", url: "./books.json" }));
  for (const book of books) {
    if (
      book.coverUrl.startsWith("assets/") &&
      (!fs.existsSync(book.coverUrl) || book.coverUrl.includes(".."))
    )
      throw Error("Invalid cover path for " + book.id);
  }
  if (process.argv.includes("--online")) {
    const options = { strict: true, fetch, cacheDir: ".catalog-cache" };
    await enrich(await sync(sources, options), options);
  }
  console.log(
    "Validated " + raw.length + " records and " + sources.length + " sources.",
  );
}
validate().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
