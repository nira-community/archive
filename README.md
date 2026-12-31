# Nira’s Archive

A searchable collection of programming books. [Add a link, mirror or hosted catalog](CONTRIBUTING.md).

Run `node scripts/build.cjs`, then open `index.html`. Optional personal books in `local/books.json` need a title and author and stay on your machine.

Pull requests run validation and tests. On changes to `main` and daily, GitHub Actions syncs catalogs, checks public links across hosts and publishes the static site. The cached history tracks the latest 10,000 changes. Each run saves a 30-day history artifact.

## Use the archive

Press `/` to search, Escape to clear the search, and the arrow keys to move between focused books. Use **More filters and export** to save matching results as JSON or CSV. Exports omit blocked links. Recently added uses the date first seen by the build cache.

Run `node scripts/build.cjs --check-links` to refresh public link status and the [HaGeZi TIF Mini](https://github.com/hagezi/dns-blocklists) domain list. The build checks all providers, follows up to four HTTPS redirects, and reuses previous results if the ten-minute check budget runs out. See [security and reporting](SECURITY.md).

Run `node --test tests/*.test.cjs` for offline tests. After building into a fresh folder with `node scripts/build.cjs --pages`, run `node tests/browser.cjs` with optional `playwright-core` and Edge installed. Set `BROWSER_CHANNEL=chrome` to use Chrome.

## Recover a catalog

Successful nonempty builds keep the latest two distinct public snapshots under `.catalog-cache/`. Run `node scripts/build.cjs --recover` or `node scripts/build.cjs --recover previous` to extract a new folder. Review the recovered `books.json` and `sources.json` before copying them into `data/`. The combined `resolved.json` includes hosted entries for reference. Keep a separate copy of the snapshots for durable storage.
