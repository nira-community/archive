// Optional end-to-end checks. Run after a Pages build with playwright-core available.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { hash } = require("../scripts/cache.cjs");
const { readCatalog } = require("../scripts/catalog.js");
const site = path.resolve(__dirname, "../_site");
const root = "https://archive.test/index.html";
const catalog = JSON.parse(fs.readFileSync(site + "/data/catalog.json"));
const sample = catalog[0];
assert.ok(sample, "Use a nonempty catalog for browser tests.");
sample.language = "English";
sample.publisher = "Fixture Press";
sample.year = "2015";
sample.copies[0].sha256 = hash("sample");
sample.copies.push({
  status: "blocked",
  name: "Test",
  url: "https://blocked.example.org/file.pdf",
  format: "PDF",
});
async function check(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 840 } });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (/content security policy/i.test(m.text())) errors.push(m.text());
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === "https://openlibrary.org") {
      const headers = { "Access-Control-Allow-Origin": "*" };
      if (url.pathname === "/books/OL123M.json")
        return route.fulfill({
          headers,
          json: { works: [{ key: "/works/OL123W" }] },
        });
      if (url.pathname === "/works/OL123W.json")
        return route.fulfill({
          headers,
          json: { description: { value: "A systems overview." } },
        });
      return route.fulfill({
        headers,
        json: {
          "ISBN:9781484200773": {
            key: "/books/OL123M",
            title: "Lookup example",
            authors: [{ name: "First Author" }],
            publishers: [{ name: "Test Press" }],
            publish_date: "April 2018",
          },
        },
      });
    }
    if (url.origin === "https://covers.openlibrary.org")
      return route.fulfill({ path: path.join(site, "assets/fav.jpg") });
    if (url.origin !== "https://archive.test") {
      errors.push(url.origin);
      return route.abort();
    }
    if (url.pathname === "/data/catalog.json")
      return route.fulfill({ json: catalog });
    const file = path.resolve(site, "." + url.pathname);
    return file.startsWith(site + path.sep) && fs.existsSync(file)
      ? route.fulfill({ path: file })
      : route.abort();
  });
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Overflow at " + width,
    );
  await page.goto(root);
  await page.waitForSelector(".book");
  const menu = page.locator(".transfers summary");
  await menu.click();
  await page.waitForSelector(".transfer-panel");
  const panel = await page.locator(".transfer-panel").boundingBox();
  assert.ok(panel.x >= 0 && panel.x + panel.width <= width);
  assert.ok(panel.y + panel.height <= 840);
  await fits();
  await page.keyboard.press("Escape");
  assert.equal(await page.isVisible(".transfer-panel"), false);
  await fits();
  await page.keyboard.press("/");
  assert.equal(await page.locator("input:focus").count(), 1);
  await page.fill("input", "no_such_title_fixture");
  await page.waitForSelector("#empty");
  await page.keyboard.press("Escape");
  assert.equal(
    await page.locator("#publisher, #year, #language, #clear").count(),
    0,
  );
  await page.selectOption("#topic", sample.topic);
  await page.fill("input", sample.isbn || sample.title);
  await page.selectOption("#sort", "recent");
  await fits();
  for (const type of ["json", "csv"]) {
    await menu.click();
    const download = page.waitForEvent("download");
    await page.click("#" + type);
    const file = await download;
    const text = fs.readFileSync(await file.path(), "utf8");
    assert.ok(text.includes("Fixture Press"));
    assert.ok(!text.includes("blocked.example.org"));
  }
  await page.locator(".book").first().click();
  await page.waitForSelector(".download-actions");
  assert.ok(page.url().endsWith("/" + sample.id + ".html"));
  assert.equal(
    await page.locator('link[rel="canonical"]').getAttribute("href"),
    "https://nira-community.github.io/archive/" + sample.id + ".html",
  );
  await fits();
  await page.goto(root + "?book=" + sample.id);
  await page.waitForSelector(".download-actions");
  assert.equal(
    await page.locator(".download-actions .primary").count(),
    sample.copies.filter((c) => c.status !== "blocked").length,
  );
  const report = new URL(
    await page.locator(".report").first().getAttribute("href"),
  );
  assert.equal(report.pathname, "/nira-community/archive/issues/new");
  assert.match(report.searchParams.get("body"), /rights concern or removal/);
  assert.ok(!report.searchParams.get("body").includes(sample.copies[0].url));
  await page.click(".host summary");
  await page.setInputFiles("input[type=file]", {
    name: "test",
    mimeType: "text/plain",
    buffer: Buffer.from("sample"),
  });
  await page.getByText("Checksum matches.").waitFor();
  await fits();
  await page.click(".save-book");
  await page.click("#saved");
  await page.waitForSelector(".book");
  for (const type of ["json", "csv"]) {
    await menu.click();
    await page.getByText("Export saved books (1)").waitFor();
    const download = page.waitForEvent("download");
    await page.click("#" + type);
    const file = await download;
    const backup = {
      name: file.suggestedFilename(),
      mimeType: type === "csv" ? "text/csv" : "application/json",
      buffer: fs.readFileSync(await file.path()),
    };
    await page.click(".bookmark");
    await page.waitForSelector("#empty");
    await fits();
    const chooser = page.waitForEvent("filechooser");
    await menu.click();
    await page.click("#import");
    await (await chooser).setFiles(backup);
    await page.getByText("1 book added.").waitFor();
    await page.waitForSelector('.bookmark[aria-pressed="true"]');
    await fits();
    await page.setInputFiles("#import-file", backup);
    await page.getByText("1 already saved.").waitFor();
    await page.reload();
    await page.waitForSelector(".book");
    assert.equal(await page.locator(".book").count(), 1);
  }
  await page.click("#about");
  await page.waitForSelector(".guide h1");
  assert.ok(page.url().endsWith("?about"));
  assert.equal(await page.locator("dialog").count(), 0);
  await page.reload();
  await page.getByRole("heading", { name: "About Nira’s Archive" }).waitFor();
  await fits();
  await page.getByRole("heading", { name: "Access and copyright" }).waitFor();
  await page.click(".guide .primary");
  assert.ok(page.url().endsWith("?contribute"));
  const preview = async () => {
    await page.click("#proposal [type=submit]");
    await page.waitForSelector("#draft");
    await fits();
    const draft = new URL(await page.getAttribute("#draft", "href"));
    assert.equal(
      draft.origin + draft.pathname,
      "https://github.com/nira-community/archive/issues/new",
    );
    return draft.searchParams.get("body");
  };
  await page.waitForSelector("#proposal [type=submit]:enabled");
  await page.fill("[name=isbn]", "9781484200773");
  await page.getByText(/Details from Open Library are locked/).waitFor();
  assert.equal(await page.locator(".fields input[readonly]").count(), 4);
  assert.equal(await page.isEditable("[name=summary]"), false);
  assert.equal(await page.getAttribute("[name=topic]", "list"), null);
  await page.fill("[name=topic]", "Machine Learning");
  await page.fill("[name=link]", "https://example.org/fixture.pdf");
  await page.click("#proposal [type=submit]");
  assert.equal(await page.isVisible("#review"), false);
  await page.selectOption("[name=format]", "PDF");
  const body = await preview();
  const json = await page.textContent("#entry-json");
  const entry = JSON.parse(json);
  assert.deepEqual(entry, {
    isbn: "9781484200773",
    topic: "Machine Learning",
    format: "PDF",
    url: "https://example.org/fixture.pdf",
  });
  assert.match(body, /A systems overview/);
  const source = { name: "Fixture", url: "./books.json" };
  assert.equal(readCatalog([entry], source)[0].topic, "Machine Learning");
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      window.copiedEntry = text;
    };
  });
  await page.click("#copy-json");
  await page.getByText("JSON copied.").waitFor();
  assert.equal(await page.evaluate(() => window.copiedEntry), json);
  assert.match(body, /First Author · Test Press · 2018/);
  assert.match(body, /PDF · https:\/\/example.org\/fixture.pdf/);
  await page.fill("[name=link]", "https://example.org/?token=example");
  assert.equal(await page.isVisible("#review"), false);
  await page.click("#proposal [type=submit]");
  await page.waitForSelector("#proposal-error:not(:empty)");
  await page.fill("[name=isbn]", "9780306406157");
  await page.getByText(/No details available/).waitFor();
  assert.equal(await page.locator(".fields input[readonly]").count(), 0);
  assert.equal(await page.inputValue("[name=bookTitle]"), "");
  await page.fill("[name=isbn]", "");
  await page.fill("[name=bookTitle]", "Manual entry");
  await page.fill("[name=author]", "Example");
  await page.fill("[name=link]", "https://example.org/other");
  await page.selectOption("[name=format]", "EPUB");
  assert.equal(await page.isEditable("[name=summary]"), true);
  await page.click("#proposal [type=submit]");
  assert.equal(await page.isVisible("#review"), false);
  await page.fill("[name=summary]", "Manual summary.");
  const manual = await preview();
  assert.deepEqual(JSON.parse(await page.textContent("#entry-json")), {
    title: "Manual entry",
    author: "Example",
    topic: "Machine Learning",
    summary: "Manual summary.",
    format: "EPUB",
    url: "https://example.org/other",
  });
  assert.match(manual, /Manual entry/);
  assert.match(manual, /EPUB · https:\/\/example.org\/other/);
  if (sample.isbn) {
    await page.fill("[name=isbn]", sample.isbn);
    await page.click("#duplicate button");
    assert.equal(await page.inputValue("[name=target]"), sample.id);
    assert.ok((await preview()).includes(sample.id));
    assert.deepEqual(JSON.parse(await page.textContent("#entry-json")), {
      format: "EPUB",
      url: "https://example.org/other",
    });
  }
  await page.goto(root + "?book=" + sample.id);
  await page.click("#add-mirror");
  await page.waitForSelector("#proposal [type=submit]:enabled");
  assert.equal(await page.inputValue("[name=target]"), sample.id);
  assert.equal(await page.inputValue("[name=kind]"), "mirror");
  await page.goto(root + "?book=" + sample.id);
  await page.click("#fix-book");
  await page.waitForSelector("[name=notes]");
  assert.equal(await page.inputValue("[name=target]"), sample.id);
  await page.fill("[name=notes]", "Please correct the year");
  const correction = await preview();
  assert.equal(await page.isVisible("#catalog-snippet"), false);
  assert.ok(correction.includes(sample.id));
  assert.ok(correction.includes("Please correct the year"));
  assert.ok(!correction.includes(sample.copies[0].url));
  await fits();
  await page.click("#theme");
  await page.click("#library");
  await page.waitForSelector(".book");
  await fits();
  assert.deepEqual(errors, []);
  await page.close();
  console.log(width + "px passed");
}
(async () => {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
    headless: true,
  });
  try {
    for (const width of [1150, 680, 390, 320]) await check(browser, width);
  } finally {
    await browser.close();
  }
})();
