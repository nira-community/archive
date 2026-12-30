# Contribute books

Share only books you may distribute. Use stable, shareable HTTPS links without private credentials.

## Add a book or mirror

No server needed. Edit [data/books.json](data/books.json) and open a pull request. Add a new entry or append links to an existing edition’s `mirrors` array.

```json
{
  "title": "Systems Notes",
  "author": "Example Author",
  "url": "https://drive.google.com/file/d/FILE_ID/view",
  "mirrors": [
    "https://example.org/notes.pdf",
    { "name": "Backup", "url": "https://example.net/notes.epub" }
  ]
}
```

Replace the example links. Only `title`, `author` and `url` are required. Sharing pages open at the provider. Direct PDF and EPUB links offer previews. Set `"preview": false` if the host blocks them.

## Find an ISBN and cover

1. Check the book’s copyright page or [search Open Library](https://openlibrary.org/search) by title and author. Match the edition, year and format before copying the ISBN.
2. Add the optional `isbn` field as a quoted ISBN-10 or ISBN-13. For example, the second edition of *Pro Git* in paperback uses `"isbn": "978-1-4842-0077-3"`. Leave it out if unsure. Matching ISBNs group mirrors together.
3. The archive fetches the cover automatically. To check it, replace the digits in [this Open Library cover link](https://covers.openlibrary.org/b/isbn/9781484200773-M.jpg?default=false) with your ISBN without hyphens or spaces.

To override the cover, add `"coverUrl": "covers/notes.jpg"` and host the image beside your catalog in `covers/`. For this repository, use `assets/covers/notes.jpg`. If neither image loads, the archive generates a cover.

## Host your own catalog

Publish a JSON array of the same entries at a public HTTPS URL without redirects. Relative paths like `"file": "books/notes.pdf"` work alongside third-party links. Keep covers on the catalog host. Limit each catalog to 2 MB and 5,000 books.

Add your catalog to [data/sources.json](data/sources.json) in a pull request.

```json
{ "name": "My Library", "url": "https://library.example.org/books.json" }
```

Once merged, the daily build picks up edits to your hosted catalog.
