# Contribute to Nira’s Archive

Share only books you have permission to distribute. Use permanent HTTPS links without credentials or signed tokens. Each edition supports up to 10 mirrors.

| I want to… | Edit |
| --- | --- |
| [Add a book](#add-a-book) | [data/books.json](data/books.json) |
| [Add a mirror](#add-a-mirror) | The existing book in [data/books.json](data/books.json) |
| [Register a hosted catalog](#register-a-hosted-catalog) | [data/sources.json](data/sources.json) |

## Add a book

You don’t need a server. A Google Drive or Dropbox sharing link works.

1. Search the catalog for the title or ISBN. If the same edition is listed, [add a mirror](#add-a-mirror).
2. Add this object inside the existing `[ ]` in `data/books.json`. Replace the example values and separate entries with commas.

```json
{
  "isbn": "9781484200773",
  "topic": "Tools",
  "format": "PDF",
  "url": "https://drive.google.com/file/d/FILE_ID/view"
}
```

Only `isbn` and `url` are needed when the lookup succeeds. Include `topic` for filtering and `format` for sharing links that hide the file extension.

Open Library provides metadata. Google Books is a fallback for missing records or required fields when available. Add `language` as a name such as `English` if needed. Your values take priority. If there’s no ISBN or the lookup fails, include `title` and `author` as in the mirror example.

Set `name` on a book to label its link. The default is the source name in [data/sources.json](data/sources.json). Put any corrections directly in the book entry in `data/books.json`.

Omit `id`. The build generates it from the ISBN or, when there is no ISBN, from the title, author and year. Changing a download URL or adding mirrors keeps bookmarks intact.

## Add a mirror

A mirror is another link to the **same edition**. Add `mirrors` to the existing entry or append to its current list. Use a plain URL or give the link a name.

```json
{
  "title": "Systems Notes",
  "author": "Example Author",
  "url": "https://drive.google.com/file/d/FILE_ID/view",
  "mirrors": [
    "https://example.org/notes.pdf",
    { "name": "EPUB mirror", "url": "https://example.net/notes.epub" }
  ]
}
```

Each link opens on its host. A book or named mirror can include `size` in bytes and a `sha256` checksum of 64 hexadecimal characters. Readers can check files up to 128 MiB locally without uploading them. For sharing pages, specify `format` as `PDF` or `EPUB` to show the file type.

## ISBN and covers

- **Find the ISBN.** Check the copyright page or [search Open Library](https://openlibrary.org/search) by title and author. Match the edition, year and format.
- **Add it as a string.** For example, the second edition of *Pro Git* in paperback uses `"isbn": "978-1-4842-0077-3"`. Matching ISBNs group copies together. Omit the field if unsure.
- **Check the cover.** The archive looks it up automatically. To preview it, replace the ISBN in [this cover URL](https://covers.openlibrary.org/b/isbn/9781484200773-M.jpg?default=false) without spaces or hyphens.
- **Override the cover.** Use a JPEG, PNG or WebP up to 2 MB in `assets/covers/` and set `"coverUrl": "assets/covers/notes.jpg"`. Hosted catalogs can use `"coverUrl": "covers/notes.jpg"` on their own host. If no image loads, the archive generates one.

## Register a hosted catalog

1. Publish a `books.json` array at a public HTTPS URL without redirects. Keep it within 2 MB and 5,000 books.
2. Use the book format above. For files beside your catalog, you can replace `url` with a relative path such as `"file": "books/notes.pdf"`.
3. Append this entry to `data/sources.json` using a unique name and your catalog URL.

```json
{ "name": "My Library", "url": "https://library.example.org/books.json" }
```

A maintainer should review the host and its links before adding it to the registry. The archive accepts up to 20 catalogs and 10,000 entries in total. Registered catalogs sync daily.

## Submit your change

Check the links in a private browser window, then open a pull request. Run `node scripts/validate.cjs --online` to check catalogs and ISBN lookups locally.
