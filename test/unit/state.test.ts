import { expect, test } from "vitest";
import { ConnectionError, QueryError } from "../../src/index";
import { client, fixture, grpc, json, legacy, node } from "./node";

const state = (answers: Parameters<typeof node>[0]) => client(node(answers).fetch).juris.staking.state();

test.each(["reset", "convert_tiered", "convert_bonded", "collect_stakers", "settle", "snapshot", "credit", "reconcile"])("%s is migrating", async (phase) => {
  expect(await state({ smart: { migration_status: { phase } } })).toBe("migrating");
});
test("live and failed", async () => {
  expect(await state({ smart: { migration_status: { phase: "live" } } })).toBe("live");
  expect(await state({ smart: { migration_status: { phase: "failed" } } })).toBe("failed");
});
test.each(["paused", "toString", undefined, 1, { toString: 1 }])("phase %s is an error", async (phase) => {
  await expect(state({ smart: { migration_status: { phase } } })).rejects.toBeInstanceOf(QueryError);
});

test("the recorded mainnet error is legacy when not frozen", async () => {
  expect(await state({ smart: { migration_status: legacy }, raw: { maintenance_mode: "false" } })).toBe("legacy");
  expect(await state({ smart: { migration_status: legacy }, raw: { maintenance_mode: null } })).toBe("legacy");
});
test("frozen legacy code is failed", async () => {
  expect(await state({ smart: { migration_status: legacy }, raw: { maintenance_mode: "true" } })).toBe("failed");
});
test("an unknown flag or a failing flag read is an error", async () => {
  await expect(state({ smart: { migration_status: legacy }, raw: { maintenance_mode: "1" } })).rejects.toBeInstanceOf(QueryError);
  await expect(state({ smart: { migration_status: legacy }, raw: { maintenance_mode: () => json("x", 502) } })).rejects.toBeInstanceOf(ConnectionError);
});
test("another contract is not legacy", async () => {
  await expect(state({ smart: { migration_status: () => json(fixture("other-contract-migration-status"), 500) } })).rejects.toBeInstanceOf(QueryError);
  await expect(state({ smart: { migration_status: () => grpc(5, "no such contract", 404) } })).rejects.toBeInstanceOf(QueryError);
});
test("a vesting contract with the same query type is not legacy", async () => {
  const error = () => json(fixture("vesting-migration-status"), 500);
  for (const contract_info of [null, "{}", "null", "[]", "x", JSON.stringify({ contract: "crates.io:juris-vesting-power" })])
    await expect(state({ smart: { migration_status: error }, raw: { contract_info, maintenance_mode: "false" } })).rejects.toBeInstanceOf(QueryError);
});
test("a rolled-back contract may keep the staking-v2 name", async () => {
  const contract_info = JSON.stringify({ contract: "crates.io:juris-staking-v2", version: "0.0.1" });
  expect(await state({ smart: { migration_status: legacy }, raw: { contract_info, maintenance_mode: "true" } })).toBe("failed");
});
test("another error of the legacy code is not legacy", async () => {
  const type = "Error parsing into type jp_external::staking::msg::QueryMsg: ";
  for (const message of [`${type}Invalid type`, "unknown variant `migration_status`"])
    await expect(state({ smart: { migration_status: () => grpc(2, message) }, raw: { maintenance_mode: "false" } })).rejects.toBeInstanceOf(QueryError);
});
test("an inherited phase is not an answer", async () => {
  (Object.prototype as any).phase = "live";
  try {
    await expect(state({ smart: { migration_status: {} } })).rejects.toBeInstanceOf(QueryError);
  } finally {
    delete (Object.prototype as any).phase;
  }
});
test("state passes the signal to every read", async () => {
  for (const stopAt of ["migration_status", "contract_info", "maintenance_mode"]) {
    const controller = new AbortController();
    const at = (name: string, answer: unknown) => () => (name === stopAt && controller.abort("stop"), answer);
    const n = node({ smart: { migration_status: at("migration_status", legacy()) }, raw: { contract_info: at("contract_info", '{"contract":"crates.io:juris-staking"}'), maintenance_mode: at("maintenance_mode", "false") } });
    await expect(client(n.fetch).juris.staking.state({ signal: controller.signal })).rejects.toBe("stop");
  }
});
test("AE2: an unreachable node is an error", async () => {
  await expect(state({ smart: { migration_status: () => Promise.reject(new TypeError("down")) } })).rejects.toBeInstanceOf(ConnectionError);
});
test("F1: follows migration, failure, rollback, retry and Live in one client", async () => {
  const answers: unknown[] = [{ phase: "settle" }, { phase: "failed" }, legacy(), { phase: "reset" }, { phase: "live" }];
  const c = client(node({ smart: { migration_status: () => answers.shift() }, raw: { maintenance_mode: "false" } }).fetch);
  const seen: string[] = [];
  for (let i = 0; i < 5; i++) seen.push(await c.juris.staking.state());
  expect(seen).toEqual(["migrating", "failed", "legacy", "migrating", "live"]);
});
