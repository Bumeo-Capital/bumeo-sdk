import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, expect, test } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
let files: string[] = [];
beforeAll(() => {
  execSync("npm run -s build", { cwd: root });
  files = JSON.parse(execSync("npm pack --dry-run --json --ignore-scripts", { cwd: root }).toString())[0].files.map((f: any) => f.path);
}, 120_000);

test("has no runtime dependencies", () => {
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  expect(pkg.dependencies).toBeUndefined();
  expect(pkg.peerDependencies).toBeUndefined();
});
test("the tarball holds only built files, docs, license and metadata", () => {
  expect(files).toContain("dist/index.js");
  expect(files).toContain("dist/index.d.ts");
  for (const f of files) expect(f).toMatch(/^(dist\/|docs\/|LICENSE$|README\.md$|package\.json$)/);
});
test("built files use no Node API and no import from outside the package", () => {
  for (const f of files.filter((f) => f.endsWith(".js"))) {
    const code = readFileSync(path.join(root, f), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(code, f).not.toMatch(/\bBuffer\b|\bprocess\.|node:|\brequire\(/);
    for (const [, from] of code.matchAll(/from "([^"]+)"/g)) expect(from, f).toMatch(/^\.\.?\//);
  }
});
