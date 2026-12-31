const fs = require("node:fs");
const { day, hash, read, write } = require("./cache.cjs");
const { httpsUrl } = require("./catalog.js");
const request = require("./network.cjs");
const feed =
  "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/tif.mini-onlydomains.txt";

function matcher(lines) {
  const domains = new Set(
    lines
      .toLowerCase()
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => /^[a-z0-9.-]+\.[a-z0-9-]+$/.test(s)),
  );
  return (host) => {
    const labels = host.toLowerCase().split(".");
    while (labels.length > 1) {
      if (domains.has(labels.join("."))) return true;
      labels.shift();
    }
    return false;
  };
}

async function domainPolicy(cacheDir, refresh) {
  const file = cacheDir + "/domains.json";
  let cached = read(file);
  if (refresh && (!cached || Date.now() - cached.time > day)) {
    try {
      const list = await request(feed, "GET", { limit: 8000000 });
      if (
        list
          .split("\n")
          .filter((line) => /^[a-z0-9.-]+\.[a-z0-9-]+$/i.test(line.trim()))
          .length < 1000
      )
        throw Error("Empty list");
      cached = { time: Date.now(), list };
      write(file, cached);
    } catch {
      console.warn(
        "Threat feed unavailable. Using local rules and any cached feed.",
      );
    }
  }
  const local = fs.readFileSync("data/blocked-domains.txt", "utf8");
  return {
    blocked: matcher(local + "\n" + (cached?.list || "")),
    feedTime: cached?.time || null,
  };
}

function unsafe(target, blocked) {
  try {
    return (
      blocked(target.hostname) ||
      /\.(exe|msi|bat|cmd|ps1|scr|vbs|apk|dmg|jar|lnk)$/i.test(
        decodeURIComponent(target.pathname),
      )
    );
  } catch {
    return true;
  }
}
async function probe(copy, fetch, blocked) {
  let target = httpsUrl(copy.url);
  for (let hop = 0; hop <= 4; hop++) {
    if (unsafe(target, blocked)) return "blocked";
    let result = await fetch(target.href, "HEAD", { probe: true });
    if ([405, 501].includes(result.code ?? result))
      result = await fetch(target.href, "GET", {
        probe: true,
        headers: { Range: "bytes=0-0" },
      });
    const code = result.code ?? result;
    if ([301, 302, 303, 307, 308].includes(code) && result.location) {
      try {
        target = httpsUrl(result.location, target);
      } catch {
        return "blocked";
      }
      continue;
    }
    if ([404, 410].includes(code)) return "missing";
    if ([401, 403, 451].includes(code)) return "denied";
    if (code >= 500 || code === 429) return "temporary";
    if (code >= 200 && code < 300 && code !== 204) {
      if (/text\/html/i.test(result.type || "")) return "page";
      if (
        result.size > 0 &&
        result.type &&
        !/^(?:text\/|application\/(?:json|xml))/i.test(result.type)
      )
        copy.size = result.size;
      return "available";
    }
    return "unchecked";
  }
  return "unchecked";
}

async function checkLinks(books, { fetch, cacheDir, check, policy }) {
  const path = cacheDir + "/health.json",
    previous = read(path, {}),
    current = {};
  const queue = books
    .flatMap((b) => b.copies)
    .map((copy) => {
      const key = hash(copy.url);
      return { copy, key, old: previous[key] };
    })
    .sort((a, b) =>
      (b.old?.checkedAt || "").localeCompare(a.old?.checkedAt || ""),
    );
  const deadline = Date.now() + 10 * 60 * 1000;
  async function worker() {
    while (queue.length) {
      const { copy, key, old } = queue.pop();
      if (old?.size && !check) copy.size ??= old.size;
      if (old)
        Object.assign(copy, {
          status: old.status,
          lastSuccess: old.lastSuccess,
          checkedAt: old.checkedAt,
        });
      if (unsafe(new URL(copy.url), policy.blocked)) copy.status = "blocked";
      else if (check && Date.now() < deadline) {
        copy.checkedAt = new Date().toISOString();
        try {
          copy.status = await probe(copy, fetch, policy.blocked);
        } catch {
          copy.status = old?.status === "blocked" ? "blocked" : "unchecked";
        }
        if (["page", "available"].includes(copy.status))
          copy.lastSuccess = copy.checkedAt;
      }
      current[key] = {
        size: copy.size,
        status: copy.status,
        lastSuccess: copy.lastSuccess,
        checkedAt: copy.checkedAt,
      };
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  if (check) write(path, current);
  const order = [
    "available",
    "page",
    "unchecked",
    "temporary",
    "denied",
    "missing",
    "blocked",
  ];
  for (const book of books) {
    book.feedTime = policy.feedTime;
    book.copies.sort(
      (a, b) => order.indexOf(a.status) - order.indexOf(b.status),
    );
  }
}
module.exports = { domainPolicy, checkLinks, matcher, probe };
