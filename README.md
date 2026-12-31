# Nira’s Archive

We help preserve knowledge from older programming books by keeping a catalog of editions and links. The files stay with their hosts. [How we approach access and copyright](https://nira-community.github.io/archive/index.html?about).

[Browse the archive](https://nira-community.github.io/archive/) · [Contribute a book](CONTRIBUTING.md) · [Report a problem](SECURITY.md)

## Back up and restore saved books

Open **Saved**, clear any filters and export as **JSON** or **CSV**. Choose **Import to Saved** on another device to add matching books without removing existing bookmarks. You can also import a filtered library export. Files are read locally, and only books in the current catalog can be restored.

## Run locally

With Node.js installed, run `node scripts/build.cjs` from the project folder. Then open `index.html` in your browser.

<details>
<summary>Maintenance commands</summary>

| Task | Command |
| --- | --- |
| Check public links | `node scripts/build.cjs --check-links` |
| Run tests | `node --test tests/*.test.cjs` |
| Build the website in a fresh `_site/` folder | `node scripts/build.cjs --pages` |
| Test the built site with Edge and `playwright-core` | `node tests/browser.cjs` |
| Extract the latest catalog backup | `node scripts/build.cjs --recover` |

Use `--recover previous` for the prior snapshot. Review the recovered files in `.catalog-cache/` before copying them into `data/`.

</details>
