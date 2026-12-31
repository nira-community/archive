# Nira’s Archive

A small community catalog of programming books, with a focus on older editions. We help readers find authorized copies and keep useful links from disappearing.

[Browse the archive](https://nira-community.github.io/archive/) · [Contribute a book](CONTRIBUTING.md) · [Report a problem](SECURITY.md)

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
