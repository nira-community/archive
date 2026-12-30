// Shared by the browser and the local validator. Keep the source records plain JSON.
function readCatalog(records, seen = new Set(), source = "books.json") {
  if (!Array.isArray(records)) throw new Error(source + " must contain an array of books.");
  return records.map((item, index) => {
    const fail = (message) => {
      throw new Error(source + ", book " + (index + 1) + ": " + message);
    };
    if (!item || typeof item !== "object" || Array.isArray(item)) fail("Expected a book object.");
    const text = (key) => {
      const value = item[key] ?? "";
      if (typeof value !== "string") fail(key + " must be a string.");
      return value.trim();
    };
    const title = text("title"),
      author = text("author");
    if (!title || !author) fail("Include a title and author.");
    const url = text("url");
    let driveId = text("driveId");
    if (Boolean(url) === Boolean(driveId)) fail("Provide either url or driveId.");
    let resourceKey = "";
    if (url) {
      let link;
      try {
        link = new URL(url);
      } catch {
        fail("Invalid URL.");
      }
      if (link.protocol !== "https:" || link.username || link.password) fail("Use an HTTPS link.");
      if (link.hostname === "drive.google.com") {
        driveId =
          link.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/)?.[1] ||
          (link.pathname === "/open" && link.searchParams.get("id"));
        if (!driveId) fail("Use a Drive file link, not a folder.");
        resourceKey = link.searchParams.get("resourcekey") || "";
      }
    }
    if (driveId && !/^[\w-]+$/.test(driveId)) fail("Invalid Drive ID.");
    const id = text("id") || driveId || url;
    if (seen.has(id)) fail("Duplicate ID or link for " + title);
    seen.add(id);
    const access = text("access").toLowerCase() || (driveId ? "restricted" : "open");
    if (!["restricted", "open"].includes(access)) fail("Use open or restricted for access.");
    const format = text("format").toUpperCase() || (driveId ? "PDF" : "");
    if (format && !["PDF", "EPUB", "WEB"].includes(format)) fail("Use PDF, EPUB or Web.");
    const topic = text("topic") || "General",
      summary = text("summary");
    const isbn = text("isbn").replace(/[\s-]/g, "").toUpperCase();
    if (isbn && !/^(?:\d{9}[\dX]|97[89]\d{10})$/.test(isbn)) fail("Expected ISBN-10 or ISBN-13.");
    const coverUrl = text("coverUrl");
    if (coverUrl && !/^(https:\/\/|(?:\.\/)?[\w-]+[./])/i.test(coverUrl))
      fail("Use a relative cover path or HTTPS.");
    const cover = item.cover ?? index % 10;
    if (!Number.isInteger(cover) || cover < 0 || cover > 9) fail("cover must be 0–9.");
    const searchText = [title, author, topic, summary, format, isbn, driveId ? "drive" : ""]
      .join(" ")
      .toLowerCase();
    return {
      id,
      title,
      author,
      topic,
      summary,
      access,
      format,
      isbn,
      cover,
      coverUrl,
      url,
      driveId,
      resourceKey,
      searchText,
    };
  });
}

if (typeof module !== "undefined") module.exports = readCatalog;
