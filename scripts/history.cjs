const { read, write, hash } = require("./cache.cjs");

// Keep historical URLs and titles out of the public site.
function updateHistory(books, cacheDir, time = new Date().toISOString()) {
  const file = cacheDir + "/history.json";
  const { previous = {}, events = [] } = read(file, {});
  const current = Object.create(null);
  for (const book of books) {
    const copies = book.copies
      .map(({ name, url, format, sha256 }) => ({ name, url, format, sha256 }))
      .sort((a, b) => a.url.localeCompare(b.url));
    const { feedTime, addedAt, ...metadata } = book;
    const digest = hash(JSON.stringify({ ...metadata, copies }));
    current[book.id] = digest;
    if (previous[book.id] !== digest)
      events.push({
        time,
        id: book.id,
        action: Object.hasOwn(previous, book.id) ? "updated" : "added",
      });
  }
  for (const id of Object.keys(previous))
    if (!Object.hasOwn(current, id))
      events.push({ time, id, action: "removed" });
  write(file, { previous: current, events: events.slice(-10000) });
}
module.exports = updateHistory;
