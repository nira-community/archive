const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const day = 86400000;
const hash = (text) => createHash("sha256").update(text).digest("hex");

function read(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}
function write(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + ".tmp", JSON.stringify(value));
  fs.renameSync(file + ".tmp", file);
}
module.exports = { day, hash, read, write };
