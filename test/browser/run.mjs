// Installs the packed package into a fresh project, bundles one page with Vite and with webpack without
// extra configuration, and runs it in Chromium. Uses a local fake node, or the public LCD nodes with --public.
import { execSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "vite";
import webpack from "webpack";

const PUBLIC = ["https://tc-lcd.luncgoblins.com", "https://terra-classic-lcd.publicnode.com", "https://lcd.terra-classic.hexxagon.io"];
const isPublic = process.argv.includes("--public");
// Live for the first state reads, then failed. Its answers may be cached, which the SDK must not use.
let phases = 0;
const lcd = createServer((req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("cache-control", "public, max-age=60");
  const query = Buffer.from(req.url.split("/smart/")[1] ?? "", "base64url").toString();
  if (req.method !== "GET" || /[+%]/.test(req.url)) return res.writeHead(501).end();
  if (req.url.includes("blocks/latest")) return res.end(JSON.stringify({ block: { header: { time: "2026-12-01T00:00:00.5Z" } } }));
  if (query.includes("migration_status")) return res.end(JSON.stringify({ data: { phase: ++phases <= 4 ? "live" : "failed" } }));
  if (query.includes("positions_by_owner")) return res.end(JSON.stringify({ data: [] }));
  res.writeHead(500).end(JSON.stringify({ code: 2, message: "query wasm contract failed" }));
});
await new Promise((resolve) => lcd.listen(0, "127.0.0.1", resolve));
const nodes = isPublic ? PUBLIC : [`http://127.0.0.1:${lcd.address().port}`];

const root = path.resolve(import.meta.dirname, "../..");
const work = path.join(import.meta.dirname, ".work");
rmSync(work, { recursive: true, force: true });
mkdirSync(work);
execSync(`npm pack --pack-destination ${work}`, { cwd: root, stdio: "pipe" });
const tarball = execSync("ls *.tgz", { cwd: work }).toString().trim();
writeFileSync(path.join(work, "package.json"), '{"private":true,"type":"module"}');
execSync(`npm install --no-audit --no-fund ./${tarball}`, { cwd: work, stdio: "pipe" });
writeFileSync(path.join(work, "main.js"), `
import { BumeoError, ConnectionError, ConfigurationError, NotLiveError, QueryError, createBumeoClient } from "@bumeo/sdk";
const outcome = (p) => p.then(() => "answer", (e) => (e instanceof BumeoError ? e.name : String(e)));
window.result = Promise.all(window.nodes.map(async (lcd) => {
  const { staking } = createBumeoClient({ lcd, fetch: window.fetch }).juris; // the native fetch, unbound
  const plain = createBumeoClient({ lcd }).juris.staking;
  return {
    lcd,
    state: await staking.state(),
    same: (await plain.state()) === (await staking.state()),
    odd: await outcome(plain.userInfo("a???")), // "???" puts base64url characters into the path
    block: await outcome(plain.positions("terra1x")),
    claim: await outcome(plain.messages.claim()),
    claimAgain: await outcome(plain.messages.claim()),
  };
}));
window.names = [ConnectionError, QueryError].map((E) => new E("x").name).concat(new ConfigurationError("x").name, new NotLiveError("failed").name);
`);
writeFileSync(path.join(work, "index.html"), '<!doctype html><script type="module" src="/main.js"></script>');
await build({ root: work, logLevel: "error", build: { outDir: "out-vite" } });
await new Promise((resolve, reject) =>
  webpack({ mode: "production", context: work, entry: "./main.js", output: { path: path.join(work, "out-webpack") } }, (err, stats) =>
    err || stats.hasErrors() ? reject(err ?? new Error(stats.toString())) : resolve()));
writeFileSync(path.join(work, "out-webpack/index.html"), '<!doctype html><script src="/main.js"></script>');

const browser = await chromium.launch();
let failed = false;
const check = (out, what, ok) => {
  console.log(ok ? "ok  " : "FAIL", out, JSON.stringify(what));
  failed ||= !ok;
};
for (const out of ["out-vite", "out-webpack"]) {
  const server = createServer((req, res) => {
    const file = path.join(work, out, req.url === "/" ? "index.html" : req.url);
    if (!existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": file.endsWith(".js") ? "text/javascript" : "text/html" }).end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const page = await browser.newPage();
  page.on("pageerror", (e) => { console.error(out, e); failed = true; });
  phases = 0;
  await page.addInitScript((n) => (window.nodes = n), nodes);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction("window.result");
  const names = await page.evaluate("window.names");
  check(out, names, names.join() === "ConnectionError,QueryError,ConfigurationError,NotLiveError");
  for (const r of await page.evaluate("window.result")) {
    const read = [r.odd, r.block].every((x) => x === "QueryError" || x === "answer");
    const ok = isPublic
      ? ["legacy", "migrating", "failed", "live"].includes(r.state) && r.same && read && r.claim === (r.state === "live" ? "answer" : "NotLiveError")
      : r.state === "live" && r.same && r.odd === "QueryError" && r.block === "answer" && r.claim === "answer" && r.claimAgain === "NotLiveError";
    check(out, r, ok);
  }
  server.close();
}
await browser.close();
lcd.close();
process.exit(failed ? 1 : 0);
