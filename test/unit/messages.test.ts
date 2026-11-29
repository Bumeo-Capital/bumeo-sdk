import { expect, test } from "vitest";
import { InvalidInputError, NotLiveError, type ExecuteMessage } from "../../src/index";
import { client, fixture, grpc, json, legacy, live, node, STAKING, TOKEN } from "./node";
import { checkExecute, checkHook } from "./schema";

const ID = "9007199254740993";
const liveNode = () => node({ smart: { migration_status: live } });
const messages = (n: ReturnType<typeof node>) => client(n.fetch).juris.staking.messages;
const hook = (m: ExecuteMessage) => JSON.parse(Buffer.from((m.msg as any).send.msg, "base64").toString());

test("the five staking messages match the schema", async () => {
  const m = messages(liveNode());
  const uluna = { native_token: { denom: "uluna" } };
  const token = { token: { contract_addr: "terra1x" } };
  const built: [ExecuteMessage, object][] = [
    [await m.unstake({ amount: "5" }), { unstake: { amount: "5" } }],
    [await m.elevate({ amount: 5n, toTier: "gold" }), { elevate: { amount: "5", to_tier: "gold" } }],
    [await m.elevate({ amount: 5n, toTier: "gold", id: ID }), { elevate: { id: ID, amount: "5", to_tier: "gold" } }],
    [await m.release({ ids: [ID, 2n] }), { release: { ids: [ID, "2"] } }],
    [await m.withdrawReleased(), { withdraw_released: {} }],
    [await m.withdrawReleased({ limit: 3 }), { withdraw_released: { limit: 3 } }],
    [await m.claim(), { claim: {} }],
    [await m.claim({ assets: [uluna, token] }), { claim: { denoms: ["uluna", "terra1x"] } }],
  ];
  for (const [message, expected] of built) {
    expect(message).toEqual({ contract: STAKING, msg: expected, funds: [] });
    checkExecute(message.msg);
    expect(JSON.stringify(message)).not.toContain("null");
    expect(JSON.parse(JSON.stringify(message))).toStrictEqual(message);
  }
});

test("stake is a cw20 send of JURIS", async () => {
  const m = messages(liveNode());
  for (const [tier, expected] of [[undefined, { stake: {} }], ["bronze", { stake: { tier: "bronze" } }]] as const) {
    const message = await m.stake({ amount: "7", tier });
    expect(message).toMatchObject({ contract: TOKEN, funds: [], msg: { send: { contract: STAKING, amount: "7" } } });
    expect(hook(message)).toStrictEqual(expected);
    checkHook(hook(message));
  }
});

test("AE1: a rollback after Live gives an error and no message", async () => {
  const answers: unknown[] = [live, legacy()];
  const m = messages(node({ smart: { migration_status: () => answers.shift() }, raw: { maintenance_mode: "true" } }));
  await m.elevate({ amount: "5", toTier: "gold" });
  const error = await m.elevate({ amount: "5", toTier: "gold" }).catch((e) => e);
  expect(error).toBeInstanceOf(NotLiveError);
  expect(error.state).toBe("failed");
});

test.each([
  ["legacy", { smart: { migration_status: legacy }, raw: { maintenance_mode: "false" } }],
  ["migrating", { smart: { migration_status: { phase: "settle" } } }],
  ["failed", { smart: { migration_status: { phase: "failed" } } }],
] as const)("%s gives a not-Live error for every action", async (state, answers) => {
  const m = messages(node(answers));
  const all = [m.stake({ amount: "1" }), m.unstake({ amount: "1" }), m.elevate({ amount: "1", toTier: "gold" }), m.release({ ids: ["1"] }), m.withdrawReleased(), m.claim()];
  for (const result of await Promise.allSettled(all)) expect(result).toMatchObject({ status: "rejected", reason: { name: "NotLiveError", state } });
});

const actions = (m: ReturnType<typeof messages>, o = {}) => [m.stake({ amount: "1" }, o), m.unstake({ amount: "1" }, o), m.elevate({ amount: "1", toTier: "gold" }, o), m.release({ ids: ["1"] }, o), m.withdrawReleased({}, o), m.claim({}, o)];

// AE2 and R23: an action never turns a failed state read into a message.
test.each<[string, Parameters<typeof node>[0], string]>([
  ["a rejected fetch", { smart: { migration_status: () => Promise.reject(new TypeError("down")) } }, "ConnectionError"],
  ["HTTP 429", { smart: { migration_status: () => json("x", 429) } }, "ConnectionError"],
  ["HTTP 503", { smart: { migration_status: () => json("x", 503) } }, "ConnectionError"],
  ["gRPC 14", { smart: { migration_status: () => grpc(14, "x") } }, "ConnectionError"],
  ["no data", { smart: { migration_status: () => json({}) } }, "ConnectionError"],
  ["gRPC 2", { smart: { migration_status: () => grpc(2, "out of gas") } }, "QueryError"],
  ["gRPC 3", { smart: { migration_status: () => grpc(3, "x") } }, "QueryError"],
  ["gRPC 5", { smart: { migration_status: () => grpc(5, "no such contract") } }, "QueryError"],
  ["another contract", { smart: { migration_status: () => json(fixture("other-contract-migration-status"), 500) } }, "QueryError"],
  ["a vesting contract", { smart: { migration_status: () => json(fixture("vesting-migration-status"), 500) }, raw: { contract_info: null } }, "QueryError"],
  ["an unknown phase", { smart: { migration_status: { phase: "paused" } } }, "QueryError"],
  ["null", { smart: { migration_status: null } }, "QueryError"],
  ["a failing flag read", { smart: { migration_status: legacy }, raw: { maintenance_mode: () => json("x", 502) } }, "ConnectionError"],
  ["an unknown flag", { smart: { migration_status: legacy }, raw: { maintenance_mode: "1" } }, "QueryError"],
])("%s gives no message for any action", async (_name, answers, name) => {
  for (const result of await Promise.allSettled(actions(messages(node(answers))))) expect(result).toMatchObject({ status: "rejected", reason: { name } });
});

test("a timeout gives no message", async () => {
  const m = client(() => new Promise<Response>(() => {}), { timeoutMs: 10 }).juris.staking.messages;
  for (const result of await Promise.allSettled(actions(m))) expect(result).toMatchObject({ status: "rejected", reason: { name: "ConnectionError" } });
});

test("an abort gives no message for any action", async () => {
  for (const result of await Promise.allSettled(actions(messages(liveNode()), { signal: AbortSignal.abort("stop") }))) expect(result).toEqual({ status: "rejected", reason: "stop" });
});

test("limits: 30 ids and the largest u32 pass", async () => {
  const m = messages(liveNode());
  expect((await m.release({ ids: Array.from({ length: 30 }, (_, i) => `${i}`) })).msg).toMatchObject({ release: { ids: { length: 30 } } });
  expect((await m.withdrawReleased({ limit: 0xffffffff })).msg).toEqual({ withdraw_released: { limit: 0xffffffff } });
});

test("every action reads the state again", async () => {
  const n = liveNode();
  const m = messages(n);
  await m.claim();
  await m.claim();
  expect(n.count("migration_status")).toBe(2);
});

test("invalid input sends no request", async () => {
  const n = liveNode();
  const m = messages(n) as any;
  const bad = [
    () => m.stake({ amount: 5 }), () => m.stake({ amount: "0" }), () => m.stake({ amount: "1", tier: "unbonding" }), () => m.stake({ amount: "1", tier: null }),
    () => m.unstake({ amount: "0" }), () => m.elevate({ amount: "1", toTier: "unbonding" }), () => m.elevate({ amount: "1", toTier: "gold", id: 5 }),
    () => m.release({ ids: [] }), () => m.release({ ids: Array.from({ length: 31 }, (_, i) => `${i}`) }), () => m.release({ ids: [5] }),
    () => m.withdrawReleased({ limit: 0 }), () => m.claim({ assets: [] }), () => m.claim({ assets: [{}] }), () => m.claim({ assets: null }), () => m.claim({ assets: ["uluna"] }), () => m.claim({ assets: [null] }), () => m.claim({ assets: new Array(2) }),
    () => m.claim({ assets: [{ native_token: { denom: 5 } }] }), () => m.release({ ids: ["1", , "2"] }), () => m.release({ ids: new Set(["1"]) }), () => m.release(), () => m.stake(), () => m.unstake(null),
    () => m.withdrawReleased({ limit: 2 ** 32 }), () => m.release({ ids: Array.from({ length: 32 }, () => "1") }),
  ];
  for (const call of bad) await expect(call()).rejects.toBeInstanceOf(InvalidInputError);
  expect(n.calls).toHaveLength(0);
});
