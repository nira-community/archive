const fs = require("node:fs");
const path = require("node:path");

const base = "https://nira-community.github.io/archive/";
const escape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function bookPage(template, book, url) {
  const title = book.title + " by " + book.author + " · Nira’s Archive";
  const description = (
    book.summary ||
    [book.title, book.author, book.publisher, book.year, book.topic]
      .filter(Boolean)
      .join(" · ")
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  const cover = /^(covers|assets)\/[\w./-]+$/.test(book.coverUrl)
    ? base + book.coverUrl
    : undefined;
  const data = {
    "@context": "https://schema.org",
    "@type": "Book",
    url,
    name: book.title,
    author: { "@type": "Person", name: book.author },
    description,
    image: cover,
    isbn: book.isbn || undefined,
    datePublished: book.year || undefined,
    inLanguage: book.language || undefined,
    genre: book.topic || undefined,
    publisher: book.publisher
      ? { "@type": "Organization", name: book.publisher }
      : undefined,
  };
  const metadata = `<title>${escape(title)}</title>
    <link rel="canonical" href="${url}" />
    <meta name="description" content="${escape(description)}" />
    <meta property="og:type" content="book" />
    <meta property="og:site_name" content="Nira’s Archive" />
    <meta property="og:title" content="${escape(title)}" />
    <meta property="og:description" content="${escape(description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${cover || base + "assets/fav.jpg"}" />
    <meta name="twitter:card" content="summary" />
    <script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`;
  const facts = [
    ["Publisher", book.publisher],
    ["Year", book.year],
    ["ISBN", book.isbn],
    ["Language", book.language],
    ["Topic", book.topic],
  ]
    .filter(([, value]) => value)
    .map(([name, value]) => `<dt>${name}</dt><dd>${escape(value)}</dd>`)
    .join("");
  const article = `<a class="back-link" href="./index.html">← Back to library</a>
    <article class="guide"><h1>${escape(book.title)}</h1>
    <p>${escape(book.author)}</p>
    <p>${escape(book.summary || "")}</p>
    <dl class="facts">${facts}</dl>
    <noscript>Enable JavaScript to check sources and save this book.</noscript></article>`;
  return template
    .replace("<body>", `<body data-book="${book.id}">`)
    .replace(
      /(<main\b[^>]*>)[\s\S]*?<\/main>/,
      (_, start) => start + article + "</main>",
    )
    .replace(
      /<!-- metadata:start -->[\s\S]*?<!-- metadata:end -->/,
      () => metadata,
    );
}

module.exports = function publishPages(directory, books) {
  const index = path.join(directory, "index.html");
  const template = fs.readFileSync(index, "utf8");
  // Book pages only use the book and download templates.
  const detail = template.replace(
    /<!-- shelf:start -->[\s\S]*?<!-- shelf:end -->/g,
    "",
  );
  const urls = [base];
  const links = [];
  for (const book of books) {
    if (!/^(?:isbn-\d{13}|book-[a-f0-9]{24})$/.test(book.id))
      throw Error("Invalid public book ID");
    const file = book.id + ".html";
    const url = base + file;
    fs.writeFileSync(path.join(directory, file), bookPage(detail, book, url));
    urls.push(url);
    links.push(
      `<li><a href="./${file}">${escape(book.title)} — ${escape(book.author)}</a></li>`,
    );
  }
  fs.writeFileSync(
    index,
    template.replace(
      "<noscript>Enable JavaScript to browse the catalog.</noscript>",
      () => `<noscript><ul>${links.join("")}</ul></noscript>`,
    ),
  );
  fs.writeFileSync(
    path.join(directory, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => "  <url><loc>" + url + "</loc></url>").join("\n")}
</urlset>\n`,
  );
};
