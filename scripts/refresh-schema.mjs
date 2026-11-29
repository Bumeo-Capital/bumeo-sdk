// node scripts/refresh-schema.mjs <bundle dir>: copies a juris-protocol handoff bundle into schema/.
// Only the parts the SDK uses are kept. source.json binds the copy to the bundle.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const EXECUTE = ["unstake", "elevate", "release", "withdraw_released", "claim"];

export const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function strip(value) {
  if (Array.isArray(value)) return value.map(strip);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).filter(([k, v]) => !(k === "description" && typeof v === "string")).map(([k, v]) => [k, strip(v)]));
}

/** Drops definitions nothing refers to any more. */
function prune(schema) {
  const { definitions = {}, ...body } = schema;
  const kept = {};
  const walk = (value) => {
    for (const [, name] of JSON.stringify(value).matchAll(/"#\/definitions\/([^"]+)"/g))
      if (!kept[name]) {
        kept[name] = definitions[name];
        walk(definitions[name]);
      }
  };
  walk(body);
  return Object.keys(kept).length ? { ...body, definitions: kept } : body;
}

export function trimSchema(idl) {
  for (const key of ["execute", "query", "cw20_hook", "responses"]) if (!idl[key]) throw new Error(`schema has no ${key}`);
  const { migration_status: status, ...responses } = strip(idl.responses);
  const execute = strip(idl.execute);
  execute.oneOf = execute.oneOf.filter((v) => EXECUTE.includes(v.required?.[0]));
  if (execute.oneOf.length !== EXECUTE.length) throw new Error("schema lacks an execute message the SDK builds");
  if (!status?.properties?.phase) throw new Error("schema has no migration phase");
  const phase = { ...status, properties: { phase: status.properties.phase }, required: ["phase"], additionalProperties: true };
  return {
    contract_name: idl.contract_name,
    contract_version: idl.contract_version,
    execute: prune(execute),
    query: prune(strip(idl.query)),
    cw20_hook: prune(strip(idl.cw20_hook)),
    responses: Object.fromEntries(Object.entries({ ...responses, migration_status: phase }).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, prune(v)])),
  };
}

export function readBundle(dir) {
  const source = JSON.parse(readFileSync(path.join(dir, "source.json"), "utf8"));
  if (!/^[0-9a-f]{40}$/.test(source.commit ?? "")) throw new Error("source.json has no commit");
  if (!/^[0-9a-f]{64}$/.test(source.wasm_sha256 ?? "")) throw new Error("source.json has no wasm_sha256");
  const schema = JSON.stringify(trimSchema(JSON.parse(readFileSync(path.join(dir, "juris-staking-v2.json"), "utf8"))), null, 2) + "\n";
  return { schema, source: { commit: source.commit, wasm_sha256: source.wasm_sha256, schema_sha256: sha256(schema) } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { schema, source } = readBundle(process.argv[2]);
  writeFileSync(new URL("../schema/juris-staking-v2.json", import.meta.url), schema);
  writeFileSync(new URL("../schema/source.json", import.meta.url), JSON.stringify(source, null, 2) + "\n");
  console.log("schema refreshed, now run npm run generate");
}
