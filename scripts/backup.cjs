const fs = require("node:fs");
const { read, write } = require("./cache.cjs");
const { readCatalog, registry } = require("./catalog.js");

// Save only public input and resolved metadata. Never copy personal records.
function backup(books, cacheDir) {
  if (!books.length) return;
  const snapshot = {
    sources: require("../data/sources.json"),
    books: require("../data/books.json"),
    resolved: books.map(({ copies, id, feedTime, addedAt, ...book }) => {
      const [primary, ...mirrors] = copies.map(
        ({ name, url, format, sha256 }) => ({ sha256, name, url, format }),
      );
      return { ...book, ...primary, mirrors };
    }),
  };
  const file = cacheDir + "/latest.json";
  const previous = read(file);
  if (JSON.stringify(previous) === JSON.stringify(snapshot)) return;
  if (previous?.resolved?.length) write(cacheDir + "/previous.json", previous);
  write(file, snapshot);
}

function recover(version, cacheDir, output) {
  if (!["latest", "previous"].includes(version))
    throw Error("Choose latest or previous.");
  const snapshot = read(cacheDir + "/" + version + ".json");
  if (!snapshot?.resolved?.length) throw Error("No matching backup.");
  registry(snapshot.sources);
  readCatalog(snapshot.books, { name: "Community", url: "./books.json" });
  fs.mkdirSync(output);
  for (const key of ["books", "sources", "resolved"])
    fs.writeFileSync(
      output + "/" + key + ".json",
      JSON.stringify(snapshot[key], null, 2) + "\n",
    );
}
module.exports = { backup, recover };
