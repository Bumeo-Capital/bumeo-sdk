// Generates src/juris/staking/generated.ts from the vendored schema.
// The file's sub-schemas each carry their own definitions, so they are merged into one root first.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { compile } from "json-schema-to-typescript";

const OUT = new URL("../src/juris/staking/generated.ts", import.meta.url);
const pascal = (s) => s.split("_").map((p) => p[0].toUpperCase() + p.slice(1)).join("");

export function mergeSchema(idl) {
  const definitions = {};
  const add = (name, schema) => {
    const known = definitions[name];
    if (known && JSON.stringify(known) !== JSON.stringify(schema)) throw new Error(`conflicting definitions of ${name}`);
    definitions[name] = schema;
  };
  const take = (name, schema) => {
    const { definitions: nested = {}, $schema, title, ...body } = schema;
    for (const [n, s] of Object.entries(nested)) add(n, s);
    add(name, body);
  };
  take("ExecuteMsg", idl.execute);
  take("QueryMsg", idl.query);
  take("Cw20HookMsg", idl.cw20_hook);
  for (const [name, schema] of Object.entries(idl.responses)) take(`${pascal(name)}QueryResponse`, schema);
  return { title: "StakingV2Schema", type: "object", additionalProperties: false, properties: {}, definitions };
}

export async function generate(idl) {
  return compile(mergeSchema(idl), "StakingV2Schema", {
    unreachableDefinitions: true,
    additionalProperties: false,
    bannerComment: "// Generated from schema/juris-staking-v2.json by scripts/generate-types.mjs. Do not edit.",
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = await generate(JSON.parse(readFileSync(new URL("../schema/juris-staking-v2.json", import.meta.url), "utf8")));
  if (process.argv.includes("--check")) {
    if (readFileSync(OUT, "utf8") !== text) {
      console.error("generated types are out of date: run npm run generate");
      process.exit(1);
    }
  } else writeFileSync(OUT, text);
}
