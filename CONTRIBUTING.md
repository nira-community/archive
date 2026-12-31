# How to Contribute

The easiest way is the [contribution form](https://nira-community.github.io/archive/index.html?contribute). Choose a new book, a mirror or a correction. Preview the details, then continue to GitHub and submit the public issue for review. A GitHub account is required. Share only authorized sources and omit personal information or private links.

For a pull request, follow the steps below.

## 1. Check the library

[Search the archive](https://nira-community.github.io/archive/) by title or ISBN. The ISBN is the number on the book’s copyright page. You can also [search Open Library](https://openlibrary.org/search) by title and author. Match the edition, year and format.

- **New title or different edition?** Add a new book.
- **Same edition?** Add a mirror, which is another link to that book.
- **Broken link?** Use **Report** beside the download, or replace the link if you have a working one.

## 2. Edit the book list

[Open books.json in GitHub’s editor](https://github.com/nira-community/archive/edit/main/data/books.json). If GitHub asks you to fork the repository, accept to make your own copy.

### Add a book

Put a comma after the last `}` in the list. Paste the example below **before the final `]`** and replace both values. Don’t put a comma after the new entry.

```json
{
  "isbn": "9781484200773",
  "url": "https://example.org/book.pdf"
}
```

The archive generates the ID and looks up the title, author and cover. If there’s no ISBN or the lookup fails, include the title and author yourself.

```json
{
  "title": "Systems Notes",
  "author": "Example Author",
  "url": "https://example.org/notes.pdf"
}
```

### Add a mirror

Find the existing book. Keep its original fields and add `mirrors` as shown below. If it already has a list, add your link inside the brackets. Separate links with commas.

```json
{
  "isbn": "9781484200773",
  "url": "https://example.org/book.pdf",
  "mirrors": [
    "https://example.net/book.pdf",
    { "name": "EPUB mirror", "url": "https://example.org/book.epub" }
  ]
}
```

## 3. Send your change for review

1. Select **Commit changes** and give your edit a short title, such as “Add Systems Notes”.
2. Save your change on a new branch. A branch keeps your edit separate while it’s reviewed.
3. Select **Create pull request**. This asks a maintainer to check your edit and add it to the archive.

If a check fails, look for a missing comma, an extra comma at the end, or a value missing double quotes. You can edit the same branch to fix it.

<details>
<summary>Optional fields and custom covers</summary>

- Add `"format": "PDF"` or `"format": "EPUB"` for sharing pages such as Google Drive or Dropbox.
- Use `name` for the link label. Each edition supports up to 10 mirrors.
- Add `topic`, `language`, `publisher`, `year` or `summary` to fill gaps or correct automatic details.
- To supply a cover, add a JPEG, PNG or WebP up to 2 MB in `assets/covers/` and set `"coverUrl": "assets/covers/notes.jpg"`.
- A book or named mirror can include `size` in bytes and a 64-character hexadecimal `sha256` checksum.

</details>

<details>
<summary>Register a catalog on your own server</summary>

Publish a list in the same format at a permanent HTTPS address without redirects. Keep it under 2 MB and at most 5,000 books. For files on your server, you can use `"file": "books/notes.pdf"` instead of `url`.

Add a record like this to [data/sources.json](data/sources.json) and submit it for review.

```json
{ "name": "My Library", "url": "https://library.example.org/books.json" }
```

</details>
