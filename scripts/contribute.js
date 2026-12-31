async function lookupSummary(info, signal) {
  const description = (record) => {
    const text = record?.description?.value ?? record?.description;
    return typeof text === "string" ? text.trim().slice(0, 4096) : "";
  };
  const read = async (key) => {
    const response = await fetch("https://openlibrary.org" + key + ".json", {
      signal,
      credentials: "omit",
    });
    if (response.ok) return response.json();
  };
  const summary = description(info);
  if (summary || !/^\/books\/OL\d+M$/.test(info.key)) return summary;
  const editionInfo = await read(info.key);
  const work = editionInfo?.works?.[0]?.key;
  const editionSummary = description(editionInfo);
  if (editionSummary || !/^\/works\/OL\d+W$/.test(work)) return editionSummary;
  return description(await read(work));
}

function setupContribution(catalog, params) {
  const form = $("#proposal");
  const fields = form.elements;
  const review = $("#review");
  const snippet = $("#catalog-snippet");
  const code = $("#entry-json");
  const copyStatus = $("#copy-status");
  $("#copy-json").onclick = async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      copyStatus.textContent = "JSON copied.";
    } catch {
      window.getSelection().selectAllChildren(code);
      copyStatus.textContent = "JSON selected. Use your device’s Copy command.";
    }
  };
  const error = $("#proposal-error");
  const lookup = $("#lookup");
  const hint = lookup.textContent;
  const duplicate = $("#duplicate");
  const preview = form.querySelector("[type=submit]");
  const labels = {
    book: "Add book",
    mirror: "Add mirror",
    correction: "Correct listing",
  };
  const value = (name) => fields.namedItem(name).value.trim();
  const isbn = () => value("isbn").replace(/[\s-]/g, "").toUpperCase();
  const auto = new Set();
  let timer, request, match;
  for (const book of [...catalog].sort((a, b) =>
    a.title.localeCompare(b.title),
  )) {
    const label = [book.title, book.author, book.year, book.isbn]
      .filter(Boolean)
      .join(" · ");
    fields.target.add(new Option(label, book.id));
  }

  function invalidate() {
    error.textContent = "";
    snippet.hidden = true;
    code.textContent = copyStatus.textContent = "";
    review.hidden = true;
    $("#draft").removeAttribute("href");
  }

  function checkEdition() {
    const id = isbn();
    const title = value("bookTitle").toLowerCase();
    const author = value("author").toLowerCase();
    match = catalog.find((book) => {
      if (id && book.isbn) return edition(id) === edition(book.isbn);
      return (
        title &&
        author &&
        book.title.toLowerCase() === title &&
        book.author.toLowerCase() === author &&
        (!value("year") || !book.year || value("year") === String(book.year))
      );
    });
    duplicate.hidden = !match;
    if (match)
      duplicate.querySelector("p").textContent =
        "Already listed — " +
        [match.title, match.author, match.year, match.isbn]
          .filter(Boolean)
          .join(" · ");
  }

  function stopLookup() {
    clearTimeout(timer);
    request?.abort();
    request = null;
    preview.disabled = false;
  }

  function lookupEdition() {
    stopLookup();
    for (const field of auto) {
      field.readOnly = false;
      field.value = "";
    }
    auto.clear();
    const id = isbn();
    lookup.textContent = hint;
    checkEdition();
    if (!id) return;
    let problem;
    validateIsbn(id, (message) => {
      problem = message;
    });
    if (problem) {
      lookup.textContent = problem;
      return;
    }
    if (match?.isbn) {
      lookup.textContent = "This ISBN is already in the archive.";
      return;
    }
    lookup.textContent = "Looking up this ISBN…";
    preview.disabled = true;
    timer = setTimeout(async () => {
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 6000);
      try {
        const key = "ISBN:" + id;
        const response = await fetch(
          "https://openlibrary.org/api/books?format=json&jscmd=data&bibkeys=" +
            key,
          { signal: controller.signal, credentials: "omit" },
        );
        if (!response.ok) throw Error();
        const info = (await response.json())[key];
        if (controller !== request) return;
        if (!info?.title) throw Error();
        const names = (list) =>
          list
            ?.map((item) => item.name)
            .filter(Boolean)
            .join(", ");
        const metadata = {
          bookTitle: info.title,
          author: names(info.authors),
          publisher: names(info.publishers),
          year: info.publish_date?.match(/\b\d{4}\b/)?.[0],
          summary: await lookupSummary(info, controller.signal).catch(() => ""),
        };
        if (controller !== request) return;
        for (const [name, text] of Object.entries(metadata)) {
          if (
            typeof text !== "string" ||
            !text.trim() ||
            value(name) ||
            text.length > fields[name].maxLength
          )
            continue;
          fields[name].value = text;
          fields[name].readOnly = true;
          auto.add(fields[name]);
        }
        lookup.textContent = auto.size
          ? "Details from Open Library are locked. Clear the ISBN to enter them manually."
          : "Check the details you entered below.";
        if (!value("summary")) lookup.textContent += " Please write a summary.";
        checkEdition();
      } catch {
        if (controller === request)
          lookup.textContent =
            "No details available. Enter the title and author below.";
      } finally {
        clearTimeout(timeout);
        if (controller === request) preview.disabled = false;
      }
    }, 400);
  }

  function changeKind() {
    invalidate();
    stopLookup();
    const kind = value("kind");
    for (const [selector, hide] of [
      ["#existing", kind === "book"],
      ["#new-book", kind !== "book"],
      ["#source-fields", kind === "correction"],
      ["#correction", kind !== "correction"],
    ]) {
      const group = $(selector);
      group.hidden = group.disabled = hide;
    }
    if (kind === "book") lookupEdition();
  }

  form.oninput = () => {
    invalidate();
    if (value("kind") === "book") checkEdition();
  };
  fields.kind.onchange = changeKind;
  fields.isbn.oninput = lookupEdition;
  duplicate.querySelector("button").onclick = () => {
    fields.kind.value = "mirror";
    fields.target.value = match.id;
    changeKind();
    fields.link.focus();
  };
  if (["mirror", "correction"].includes(params.get("kind"))) {
    fields.kind.value = params.get("kind");
    fields.target.value = params.get("target") || "";
  }
  changeKind();

  function fail(message, input) {
    error.textContent = message;
    input.focus();
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    invalidate();
    if (preview.disabled) return;
    const kind = value("kind");
    let book = catalog.find((item) => item.id === value("target"));
    if (kind === "book") {
      let problem;
      validateIsbn(isbn(), (message) => {
        problem = message;
      });
      if (problem) return fail(problem, fields.isbn);
      checkEdition();
      if (match)
        return fail(
          "This edition is already listed. Add a mirror or check the edition details.",
          duplicate.querySelector("button"),
        );
      if (!value("bookTitle") || !value("author"))
        return fail(
          "Enter the title and author for review.",
          !value("bookTitle") ? fields.bookTitle : fields.author,
        );
      if (!value("topic")) return fail("Enter a topic.", fields.topic);
      if (!value("summary")) return fail("Write a summary.", fields.summary);
      book = {
        title: value("bookTitle"),
        author: value("author"),
        isbn: isbn(),
        publisher: value("publisher"),
        year: value("year"),
        topic: value("topic"),
        summary: value("summary"),
      };
    }
    if (!book) return fail("Choose an existing edition.", fields.target);
    let detail;
    if (kind === "correction") {
      detail = value("notes");
      if (!detail) return fail("Describe the correction.", fields.notes);
    } else {
      let url;
      try {
        url = httpsUrl(value("link"));
      } catch {
        return fail(
          "Use a public HTTPS link without credentials or secret parameters.",
          fields.link,
        );
      }
      if (
        catalog.some((item) =>
          item.copies.some((copy) => copy.url === url.href),
        )
      )
        return fail(
          "This link is already listed. Try a different source.",
          fields.link,
        );
      const source = { format: value("format"), url: url.href };
      detail = source.format + " · " + source.url;
      const entry =
        kind === "mirror"
          ? source
          : {
              ...(book.isbn
                ? { isbn: book.isbn }
                : {
                    title: book.title,
                    author: book.author,
                    publisher: book.publisher || undefined,
                    year: book.year || undefined,
                  }),
              topic: book.topic,
              ...source,
              summary: auto.has(fields.summary) ? undefined : book.summary,
            };
      if (kind === "book")
        detail = [book.topic, book.summary, detail].join("\n\n");
      code.textContent = JSON.stringify(entry, null, 2);
      $("#paste-help").textContent =
        kind === "mirror"
          ? 'Paste this object into this edition’s "mirrors" array. If needed, add "mirrors": [] first. Separate entries with commas.'
          : "For a pull request, paste this object before the final ] in data/books.json. Add a comma after the previous book.";
      snippet.hidden = false;
    }
    const facts = [
      book.author,
      book.publisher,
      book.year,
      book.isbn && "ISBN " + book.isbn,
    ]
      .filter(Boolean)
      .join(" · ");
    const title = labels[kind] + " · " + book.title;
    const body = [book.title, facts, book.id, "", detail]
      .filter((line) => line !== undefined)
      .join("\n");
    const draft = new URL(
      "https://github.com/nira-community/archive/issues/new",
    );
    draft.searchParams.set("title", title.slice(0, 150));
    // Keep contributor text literal in GitHub Markdown.
    draft.searchParams.set(
      "body",
      body
        .split("\n")
        .map((line) => "    " + line)
        .join("\n"),
    );
    const cover = jacket(book);
    if (kind === "book" && book.isbn)
      loadCover(
        cover,
        book,
        "https://covers.openlibrary.org/b/isbn/" +
          book.isbn +
          "-M.jpg?default=false",
      );
    const description = document.createElement("div");
    const heading = document.createElement("strong");
    heading.textContent = book.title;
    description.append(heading, document.createElement("br"), facts);
    $(".preview-book").replaceChildren(cover, description);
    $("#proposal-detail").textContent = detail;
    $("#draft").href = draft.href;
    review.hidden = false;
    $("#review-heading").focus();
  };
}
