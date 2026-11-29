import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
// @ts-expect-error plain script
import { generate, mergeSchema } from "../../scripts/generate-types.mjs";
// @ts-expect-error plain script
import { readBundle, sha256, trimSchema } from "../../scripts/refresh-schema.mjs";
import { idl } from "./schema";

const committed = () => readFileSync(new URL("../../src/juris/staking/generated.ts", import.meta.url), "utf8");

test("the committed types match the vendored schema", async () => expect(await generate(idl)).toBe(committed()));
test("a changed field changes the types", async () => {
  const changed = structuredClone(idl);
  changed.responses.totals.properties.extra = { type: "string" };
  expect(await generate(changed)).not.toBe(committed());
});
test("conflicting definitions fail", () => {
  const changed = structuredClone(idl);
  changed.responses.positions.definitions.Uint128 = { type: "integer" };
  expect(() => mergeSchema(changed)).toThrow(/Uint128/);
});
test("ids and amounts are strings and release is a number", () => {
  const body = /export interface Position \{([^}]*)\}/.exec(committed())![1]!;
  expect(body).toMatch(/\bid: string/);
  expect(body).toMatch(/amount: Uint128/);
  expect(body).toMatch(/release: number/);
});
test("a bundle needs both files and all fields", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "bundle-"));
  expect(() => readBundle(dir)).toThrow();
  const full = structuredClone(idl);
  Object.assign(full, { instantiate: { description: "secret" }, migrate: { description: "secret" }, sudo: null });
  full.execute.oneOf.push({ type: "object", required: ["migration_step"], properties: { migration_step: { type: "object" } } });
  full.responses.migration_status.properties.finalizer = { description: "secret", type: "string" };
  writeFileSync(path.join(dir, "juris-staking-v2.json"), JSON.stringify(full));
  writeFileSync(path.join(dir, "source.json"), JSON.stringify({ commit: "a".repeat(40) }));
  expect(() => readBundle(dir)).toThrow(/wasm_sha256/);
  writeFileSync(path.join(dir, "source.json"), JSON.stringify({ commit: "a".repeat(40), wasm_sha256: "b".repeat(64) }));
  const { schema, source } = readBundle(dir);
  expect(schema).not.toMatch(/secret|migration_step|finalizer|instantiate/);
  expect(source.schema_sha256).toBe(sha256(schema));
  expect(() => trimSchema({ ...full, execute: { oneOf: [] } })).toThrow(/execute/);
  expect(readBundle(dir).source.commit).toBe("a".repeat(40));
});
