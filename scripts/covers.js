// Original typographic jackets. Each motif uses a 200 × 134 drawing area.
const palettes = [
  "#8cb7ff",
  "#fa9263",
  "#f6d569",
  "#b7a1ed",
  "#8bd2bf",
  "#f3b4cc",
  "#98ceeb",
  "#eb7963",
  "#c2d887",
  "#b6bdfc",
];
const repeat = (count, draw) =>
  Array.from({ length: count }, (_, i) => draw(i)).join("");

function motif(number) {
  switch (number) {
    case 0:
      return repeat(
        8,
        (i) =>
          `<path fill="currentColor" stroke="var(--paper)" stroke-width="3" d="M25 ${98 - i * 9}l75 -21 75 21 -75 22Z"/>`,
      );
    case 1:
      return repeat(
        32,
        (i) =>
          `<rect fill="currentColor" x="98" y="3" width="4" height="39" transform="rotate(${i * 11.25} 100 67)"/>`,
      );
    case 2:
      return repeat(
        20,
        (i) =>
          `<path d="M-5 ${25 + i * 4} C70 ${-60 + i * 6} 110 ${170 - i * 6} 210 ${40 + i * 4}"/>`,
      );
    case 3:
      return repeat(
        15,
        (i) =>
          `<ellipse cx="100" cy="67" rx="78" ry="24" transform="rotate(${i * 8 - 56} 100 67)"/>`,
      );
    case 4:
      return repeat(
        6,
        (i) =>
          `<path stroke-width="6" d="M${26 + i * 19} 138v-50q0 -18 18 -18h16q18 0 18 -18V18"/><circle fill="currentColor" cx="${78 + i * 19}" cy="15" r="6"/>`,
      );
    case 5:
      return repeat(
        12,
        (i) =>
          `<rect x="${30 + i * 5}" y="${7 + i * 4}" width="${140 - i * 10}" height="${120 - i * 8}" rx="22" transform="rotate(${i * 6} 100 67)"/>`,
      );
    case 6:
      return repeat(
        13,
        (i) => `<circle cx="${95 + i * 3}" cy="67" r="${62 - i * 4}"/>`,
      );
    case 7:
      return repeat(
        14,
        (i) => `<path d="M0 ${i * 8}L100 ${132 - i * 10} 200 ${i * 8}"/>`,
      );
    case 8:
      return repeat(
        60,
        (i) =>
          `<circle fill="currentColor" cx="${19 + 18 * (i % 10)}" cy="${18 + 20 * Math.floor(i / 10)}" r="${2 + (i % 7)}"/>`,
      );
    default:
      return repeat(10, (i) => `<path d="M${12 * i} 132l50 -125 48 125Z"/>`);
  }
}
// Keep the generated cover until a locally cached image loads.
function loadCover(cover, book, previewUrl) {
  if (!previewUrl && (!book.coverUrl || book.coverUrl.startsWith("https:")))
    return;
  const image = new Image();
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.style.visibility = "hidden";
  image.onerror = () => image.remove();
  image.onload = () => {
    if (image.naturalWidth <= 1) {
      image.remove();
      return;
    }
    image.style.visibility = "visible";
    cover.replaceChildren(image);
  };
  image.src = previewUrl || book.coverUrl;
  cover.append(image);
}
function jacket(book) {
  const cover = document.createElement("span");
  const index = book.cover ?? 0;
  cover.className = book.title.length > 36 ? "jacket compact" : "jacket";
  cover.style.setProperty("--paper", palettes[index % palettes.length]);
  cover.style.backgroundColor = "var(--paper)";
  cover.setAttribute("aria-hidden", "true");
  cover.innerHTML = `<span class="series"></span><b></b><svg viewBox="0 0 200 134" fill="none" stroke="currentColor" stroke-width="2">${motif(index % 10)}</svg>`;
  cover.querySelector(".series").textContent = book.topic;
  cover.querySelector("b").textContent = book.title;
  loadCover(cover, book);
  return cover;
}
