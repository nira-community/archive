// Public HTTPS only. Resolve and check the address used by the actual connection.
const https = require("node:https");
const dns = require("node:dns");
const { BlockList } = require("node:net");
const { httpsUrl } = require("./catalog.js");
const blocked = new BlockList();
for (const range of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/3",
]) {
  const [address, bits] = range.split("/");
  blocked.addSubnet(address, Number(bits));
}
function lookup(host, options, done) {
  dns.lookup(host, { family: 4 }, (error, address) => {
    if (error) return done(error);
    if (blocked.check(address)) return done(new Error("Non-public address"));
    done(null, address, 4);
  });
}

async function request(url, method, options = {}) {
  const target = httpsUrl(url);
  return new Promise((resolve, reject) => {
    const req = https.request(
      target,
      {
        method,
        lookup,
        family: 4,
        agent: false,
        signal: AbortSignal.timeout(10000),
        headers: {
          "User-Agent":
            "Nira-Archive/1.0 (https://github.com/nira-community/archive)",
          ...options.headers,
        },
      },
      (res) => {
        res.on("error", reject);
        if (method === "HEAD" || options.probe) {
          const h = res.headers;
          const size = Number(
            h["content-range"]?.split("/")[1] ?? h["content-length"],
          );
          resolve({
            code: res.statusCode,
            location: h.location,
            type: h["content-type"],
            size: Number.isSafeInteger(size) ? size : 0,
          });
          res.destroy();
          return;
        }
        if (options.detailed && res.statusCode === 304) {
          res.resume();
          resolve({ unchanged: true });
          return;
        }
        if (
          options.binary &&
          options.coverRedirects &&
          [301, 302, 307, 308].includes(res.statusCode) &&
          (options.hops || 0) < 4
        ) {
          res.resume();
          try {
            const next = httpsUrl(res.headers.location, target);
            if (
              next.hostname !== "covers.openlibrary.org" &&
              !/^(?:[a-z0-9-]+\.)*archive\.org$/.test(next.hostname)
            )
              throw Error("Unexpected cover redirect");
            resolve(
              request(next.href, "GET", {
                binary: true,
                coverRedirects: true,
                hops: (options.hops || 0) + 1,
              }),
            );
          } catch (error) {
            reject(error);
          }
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error("Catalog HTTP " + res.statusCode));
          res.destroy();
          return;
        }
        let length = 0;
        const chunks = [];
        res.on("data", (chunk) => {
          length += chunk.length;
          if (length > (options.limit || 2_000_000))
            res.destroy(new Error("Response exceeds size limit"));
          else chunks.push(chunk);
        });
        res.on("end", () =>
          resolve(
            options.binary
              ? { body: Buffer.concat(chunks) }
              : options.detailed
                ? {
                    text: Buffer.concat(chunks).toString("utf8"),
                    etag: res.headers.etag,
                    modified: res.headers["last-modified"],
                  }
                : Buffer.concat(chunks).toString("utf8"),
          ),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}
module.exports = request;
