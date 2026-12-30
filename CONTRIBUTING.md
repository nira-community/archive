# Host a collection

Publish books you created or have permission to distribute. Credit authors, link to the original work when applicable and include license information in the summary. Keep private documents, access tokens and expiring links out of the public catalog.

## 1. Publish books.json

Host a UTF-8 JSON array at a stable public HTTPS URL. A complete example:

```json
[
  {
    "id": "systems-notes",
    "title": "Systems Notes",
    "author": "Example Author",
    "topic": "Systems",
    "file": "books/notes.pdf",
    "coverUrl": "covers/notes.webp",
    "summary": "My course notes, licensed CC BY 4.0."
  }
]
```

Provide title, author and either file or url. Relative links resolve beside the catalog. Host files and cover images on the same origin as the catalog. The catalog must return HTTP 200 directly on standard HTTPS, be reachable over public IPv4, and stay within 2 MB and 5,000 records.

- Use a stable id unique to the catalog. Without one, the resolved URL is used.
- Optional format is PDF, EPUB or WEB. The default follows the extension, otherwise WEB.
- Optional access is open or restricted. Open is the default. Restricted links go to the host for authorization and are excluded from availability probes.
- Optional isbn is a quoted ISBN-10 or ISBN-13 for this edition. Equal ISBNs group mirrors together. Omit it if unknown.
- Optional fields include topic, summary, coverUrl and a fallback cover design number from 0 through 9.

Set `"preview": false` for links that lead to a landing page instead of a raw PDF or EPUB. For PDF previews allow framing from the archive and serve PDFs inline. EPUB text previews require cross-origin GET permission for the archive origin. Public files can use `Access-Control-Allow-Origin: *`. The text reader supports ordinary unencrypted EPUBs up to 64 MiB with up to 32 MiB of markup. It omits images and styling. A direct source link remains available.

## 2. Register once

Open a pull request adding your entry to data/sources.json. Replace the example domain.

```json
[
  { "name": "Nira Community", "url": "./books.json" },
  { "name": "My Library", "url": "https://library.example.org/books.json" }
]
```

Run `node scripts/build.cjs` and confirm the log shows the expected record count. After approval, update your own books.json to add or remove books. The daily build picks up changes. To withdraw everything, serve an empty array or request removal of your registry entry.

## Report a problem

Open a repository issue with the public catalog URL, title and requested correction or removal. Do not post private information. Maintainers can remove the source and run the workflow again.
