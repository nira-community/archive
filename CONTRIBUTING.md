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

## Host your own catalog

Publish a JSON array of the same entries at a public HTTPS URL without redirects. Relative paths like `"file": "books/notes.pdf"` work alongside third-party links. Keep covers on the catalog host. Limit each catalog to 2 MB and 5,000 books.

Add your catalog to [data/sources.json](data/sources.json) in a pull request.

```json
{ "name": "My Library", "url": "https://library.example.org/books.json" }
```

Once merged, the daily build picks up edits to your hosted catalog.
