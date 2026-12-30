# Nira’s Archive

A static programming library. Contributors host their own books. Nira publishes a searchable index, source links and browser readers. No accounts, database or central book storage.

## Run

Use Node.js 20 or later. No package installation is needed.

- Run `node scripts/build.cjs` and open index.html. Repeat to refresh the local snapshot.
- Run `node --test scripts/catalog.test.cjs` for the offline catalog tests.
- From a clean checkout run `node scripts/build.cjs --pages --check-links` to prepare a public site. Deploy only the resulting **_site/** directory. The build expects this directory not to exist.

## Add a collection

Edit **data/sources.json**. The built-in entry reads **data/books.json**. Add an HTTPS catalog beside it using the [contributor guide](CONTRIBUTING.md). Only register sources you trust. Changes to their catalog will appear without another pull request.

The index groups identical URLs and matching ISBNs, including equivalent ISBN-10 and ISBN-13 values. The first entry supplies the display metadata and bookmark ID. Keep source order and IDs stable. A missing link stays selectable and working copies sort first. Search by contributor, domain, title, topic, author, format or ISBN.

## Publish

In Settings → Pages select GitHub Actions. The workflow runs on main pushes, manual runs on main and daily at 04:17 UTC. It tests the merger, pulls registered catalogs, checks published links with HEAD and publishes a static data/catalog.json. Redirects, denied checks and timeouts remain unverified. HTTP 404 and 410 mark a missing link. Files are never downloaded by the link checker.

A failed remote catalog can use a previous successful copy for seven days if the build cache is available. Otherwise that source is skipped. A broken built-in catalog or empty merged index stops the build. Remove the registry entry to exclude a source immediately on the next build.

## Personal use

Optional **local/books.json** uses the same array format with absolute HTTPS links. Personal entries stay outside public sync and link checks. Never publish the working tree, local/, scripts/catalog.local.js or .catalog-cache/. Contributors control their own hosting permissions. Browser bookmarks are device-local. ISBN cover requests go to Open Library.

## Code map

- scripts/build.cjs orchestrates local and Pages builds. catalog.js validates and merges. sync.cjs retrieves catalogs and checks availability. network.cjs limits outbound build requests.
- scripts/library.js loads and searches the index. scripts/archive.js manages the shelf and bookmarks. scripts/reader.js handles source selection and previews. covers.js draws fallback jackets.
- style/ contains theme, layout and shelf CSS. assets/ contains site images.
- scripts/vendor/ includes fflate 0.8.2 and its MIT license for browser EPUB decompression.
