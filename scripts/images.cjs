const fs = require("node:fs");
const path = require("node:path");

function imageType(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 24 || bytes.length > 2_000_000)
    throw Error("Cover must be an image up to 2 MB.");
  const header = bytes.subarray(0, 12).toString("hex");
  if (
    header.startsWith("ffd8ff") &&
    bytes.readUInt16BE(bytes.length - 2) === 0xffd9
  )
    return "jpg";
  if (
    header.startsWith("89504e470d0a1a0a") &&
    bytes.toString("ascii", 12, 16) === "IHDR"
  )
    return "png";
  if (
    header.startsWith("52494646") &&
    bytes.toString("ascii", 8, 12) === "WEBP" &&
    bytes.toString("ascii", 12, 15) === "VP8"
  )
    return "webp";
  throw Error("Expected a JPEG, PNG or WebP cover.");
}

function checkLocal(file) {
  const root = path.resolve("assets/covers") + path.sep;
  const stat = fs.lstatSync(file);
  if (
    !stat.isFile() ||
    stat.size > 2_000_000 ||
    !fs.realpathSync(file).startsWith(root)
  )
    throw Error("Invalid cover path or size.");
  const type = imageType(fs.readFileSync(file));
  if (path.extname(file).toLowerCase().replace(".jpeg", ".jpg") !== "." + type)
    throw Error("Cover extension does not match image content.");
}
module.exports = { imageType, checkLocal };
