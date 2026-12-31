# Nira’s Archive

A searchable collection of programming books. [Add a link, mirror or hosted catalog](CONTRIBUTING.md).

Run `node scripts/build.cjs`, then open `index.html`. Optional personal books in `local/books.json` need a title and author and stay on your machine.

Pull requests run validation and tests. On changes to `main` and daily, GitHub Actions syncs catalogs, checks eligible links and publishes the static site. The cached history tracks the latest 10,000 changes. Each run saves a 30-day history artifact.
