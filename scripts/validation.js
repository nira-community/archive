function httpsUrl(value, base) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 4096 ||
    /[\\\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|%(?:0a|0d|00)/i.test(
      value,
    )
  )
    throw Error("Invalid URL.");
  const url = new URL(value, base);
  const sensitive =
    /^(?:(?:access|refresh|id|auth|oauth|api)?token|api(?:key|secret)|password|passwd|secret|clientsecret|authorization|auth|signature|sig|xamz(?:signature|credential|securitytoken)|xgoogsignature|sessionid|privatekey)$/i;
  for (const params of [
    url.searchParams,
    new URLSearchParams(url.hash.slice(1)),
  ])
    for (const key of params.keys())
      if (
        sensitive.test(key.replace(/[-_]/g, "")) ||
        key.toLowerCase() === "key"
      )
        throw Error(
          "Use a permanent link without secrets or signed credentials.",
        );
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hostname.endsWith(".") ||
    url.hostname.includes("..") ||
    url.hostname.startsWith("[") ||
    !url.hostname.includes(".") ||
    /^[\d.]+$/.test(url.hostname) ||
    /\.(localhost|local|internal)\.?$/i.test(url.hostname)
  ) {
    throw new Error(
      "Use a public HTTPS URL without credentials or custom ports.",
    );
  }
  return url;
}

function edition(isbn) {
  if (isbn.length !== 10) return isbn;
  const digits = "978" + isbn.slice(0, 9);
  const sum = [...digits].reduce(
    (n, d, i) => n + Number(d) * (i % 2 ? 3 : 1),
    0,
  );
  return digits + ((10 - (sum % 10)) % 10);
}

function validateIsbn(isbn, fail) {
  if (isbn && !/^(?:\d{9}[\dX]|97[89]\d{10})$/.test(isbn))
    fail("Invalid ISBN.");
  if (isbn) {
    const score = [...isbn].reduce(
      (sum, c, i) =>
        sum +
        (c === "X" ? 10 : Number(c)) *
          (isbn.length === 10 ? 10 - i : i % 2 ? 3 : 1),
      0,
    );
    if (score % (isbn.length === 10 ? 11 : 10))
      fail("Incorrect ISBN check digit.");
  }
}
if (typeof module !== "undefined")
  module.exports = { httpsUrl, edition, validateIsbn };
