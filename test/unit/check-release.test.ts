import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
// @ts-expect-error plain script
import { checkRelease } from "../../scripts/check-release.mjs";
// @ts-expect-error plain script
import { sha256 } from "../../scripts/refresh-schema.mjs";

const commit = "a".repeat(40);
const wasm_sha256 = "b".repeat(64);
const schema = "{}";
const schema_sha256 = sha256(schema);
const good = { commit, wasm_sha256, schema_sha256 };

test("a prerelease needs no wasm checksum", () => expect(checkRelease("v0.0.1-next.0", "0.0.1-next.0", { ...good, wasm_sha256: null }, schema)).toBe("next"));
test("a complete release passes", () => expect(checkRelease("v0.0.1", "0.0.1", good, schema)).toBe("latest"));
test.each([[{ ...good, wasm_sha256: null }, /wasm_sha256/], [{ ...good, commit: undefined }, /commit/], [{ ...good, schema_sha256: wasm_sha256 }, /schema/]])("an incomplete source is refused", (source, error) => {
  expect(() => checkRelease("v0.0.1", "0.0.1", source, schema)).toThrow(error);
});
test("a different tag is refused", () => expect(() => checkRelease("v0.0.2", "0.0.1", good, schema)).toThrow(/tag/));
test("the committed source names the committed schema", () => {
  const read = (f: string) => readFileSync(new URL(`../../schema/${f}`, import.meta.url), "utf8");
  expect(JSON.parse(read("source.json")).schema_sha256).toBe(sha256(read("juris-staking-v2.json")));
});
