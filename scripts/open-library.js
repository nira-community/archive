// Shared by the catalog build and the contribution form.
function booksUrl(keys) {
  return (
    "https://openlibrary.org/api/books?format=json&jscmd=data&bibkeys=" + keys
  );
}
function coverUrl(isbn) {
  return (
    "https://covers.openlibrary.org/b/isbn/" + isbn + "-M.jpg?default=false"
  );
}
function description(item) {
  const value = item?.description?.value ?? item?.description;
  if (typeof value === "string") return value.trim().slice(0, 4096);
}
function openLibraryFields(entry) {
  const names = (list) =>
    list
      ?.map((item) => item?.name)
      .filter(Boolean)
      .join(", ");
  return {
    edition: entry.key,
    summary: description(entry),
    title: entry.title,
    author: names(entry.authors),
    publisher: names(entry.publishers),
    year: entry.publish_date?.match(/\b\d{4}\b/)?.[0],
    cover: entry.cover?.medium,
  };
}

if (typeof module !== "undefined")
  module.exports = { booksUrl, coverUrl, description, openLibraryFields };
