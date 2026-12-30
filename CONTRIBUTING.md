# Add your collection

Only share books you have permission to distribute.

## 1. Host your catalog

Publish `books.json` at a public HTTPS URL without redirects. Keep books and covers on the same host.

```json
[
  {
    "title": "Systems Notes",
    "author": "Example Author",
    "file": "books/notes.pdf"
  }
]
```

Each book needs `title`, `author` and either `file` or `url`. Relative paths start at the catalog’s folder. Limit each catalog to 2 MB and 5,000 books.

## 2. Register once

Append an entry to [data/sources.json](data/sources.json) and open a pull request.

```json
{ "name": "My Library", "url": "https://library.example.org/books.json" }
```

After merging, edit your own `books.json`. The daily build picks up additions and removals.
