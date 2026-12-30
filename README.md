# Nira’s Archive

A searchable collection of programming books. [Add a link, mirror or hosted catalog](CONTRIBUTING.md).

## Run locally

With Node.js 20 or later, run `node scripts/build.cjs` and open `index.html`. Run the command again to refresh the catalog.

- `data/books.json` lists community books and mirrors.
- `data/sources.json` lists contributor catalogs.
- `local/books.json` is for personal entries only.

## Deploy

Select **Settings → Pages → GitHub Actions**. The site updates daily and on pushes to `main`. For manual hosting, publish only `_site/` after running `node scripts/build.cjs --pages` from a clean checkout.
