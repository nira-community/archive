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

async function request(url, method) {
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
        headers: { "User-Agent": "Nira-Archive/1.0" },
      },
      (res) => {
        res.on("error", reject);
        if (method === "HEAD") {
          resolve(res.statusCode);
          res.resume();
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
          if (length > 2_000_000)
            res.destroy(new Error("Catalog exceeds 2 MB"));
          else chunks.push(chunk);
        });
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      },
    );
    req.on("error", reject);
    req.end();
  });
}
module.exports = request;
