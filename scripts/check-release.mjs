// node scripts/check-release.mjs <tag>: refuses a release that must not be published and prints its npm dist-tag.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { sha256 } from "./refresh-schema.mjs";

/** A version without a prerelease suffix needs the wasm checksum of the final bundle. */
export function checkRelease(tag, version, source, schema) {
  if (tag !== `v${version}`) throw new Error(`tag ${tag} is not v${version}`);
  const match = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.exec(version);
  if (!match) throw new Error(`invalid version ${version}`);
  if (!/^[0-9a-f]{40}$/.test(source.commit ?? "")) throw new Error("schema/source.json has no commit");
  if (source.schema_sha256 !== sha256(schema)) throw new Error("schema/juris-staking-v2.json is not the one schema/source.json names");
  if (match[1]) return "next";
  if (!/^[0-9a-f]{64}$/.test(source.wasm_sha256 ?? "")) throw new Error("schema/source.json has no wasm_sha256: refresh it from the final handoff bundle");
  return "latest";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  console.log(checkRelease(process.argv[2], JSON.parse(read("package.json")).version, JSON.parse(read("schema/source.json")), read("schema/juris-staking-v2.json")));
}
