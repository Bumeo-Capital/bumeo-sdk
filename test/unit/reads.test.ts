import { expect, test, vi } from "vitest";
import { InvalidInputError, QueryError } from "../../src/index";
import { client, fixture, json, node, NOW, position } from "./node";
import { checkQuery, checkResponse, idl } from "./schema";

const B = 9007199254740993n; // 2^53 + 1 is lost in a JavaScript number
const big = (i: number) => (B + 2n * BigInt(i)).toString();
const MAX = ((1n << 128n) - 1n).toString();
const units = [big(0), big(1), big(2), big(3), MAX];
const perClass = { bonded: big(0), unbonding: big(1), bronze: big(2), silver: big(3), gold: MAX };
const uluna = { native_token: { denom: "uluna" } };
const token = { token: { contract_addr: "terra1x" } };
const answers: Record<string, any> = {
  config: {
    admin: "terra1admin", asset: token, reward_multiplier: [0, 3, 6, 12], power_multiplier: [1, 4, 7, 13],
    release_times: [21, 22, 23, 24], power_reduction: 2, reward_denoms: [uluna, token], drip_window: 60, epoch: 10, min_position: big(4), max_positions: 50,
  },
  totals: { units, total_principal: big(5), voting_power: big(6) },
  user_info: { bonded: big(0), units, open_positions: 2, voting_power: big(7) },
  user_rewards: [{ denom: uluna, amount: big(8) }, { denom: token, amount: "0" }],
  reward_denoms: [uluna, token],
  voting_power_at_height: { power: big(9), height: 7 },
  total_power_at_height: { power: big(10), height: 8 },
  positions_by_owner: [position(B, "terra1a", NOW + 1, big(11))],
  expired_positions: [position(B, "terra1a", NOW - 1, big(12))],
  stakers: [{ address: "terra1a", units, voting_power: big(13) }],
  positions: [position(B, "terra1a", NOW + 1, big(14))],
};

test("every read is exact", async () => {
  const s = client(node({ smart: answers }).fetch).juris.staking;
  const pos = (amount: string, release: number, expired: boolean) => ({ id: B.toString(), owner: "terra1a", amount, tier: "gold", release, expired });
  expect(await s.config()).toEqual({
    admin: "terra1admin", asset: token, rewardMultiplier: { unbonding: 0, bronze: 3, silver: 6, gold: 12 }, powerMultiplier: { unbonding: 1, bronze: 4, silver: 7, gold: 13 },
    releaseTimes: { unbonding: 21, bronze: 22, silver: 23, gold: 24 }, powerReduction: 2, rewardDenoms: [uluna, token], dripWindow: 60, epoch: 10, minPosition: big(4), maxPositions: 50,
  });
  expect(await s.totals()).toEqual({ units: perClass, totalPrincipal: big(5), votingPower: big(6) });
  expect(await s.userInfo("terra1a")).toEqual({ bonded: big(0), units: perClass, openPositions: 2, votingPower: big(7) });
  expect(await s.userRewards("terra1a")).toEqual(answers.user_rewards);
  expect(await s.rewardDenoms()).toEqual([uluna, token]);
  expect(await s.votingPower("terra1a")).toEqual({ power: big(9), height: 7 });
  expect(await s.totalVotingPower()).toEqual({ power: big(10), height: 8 });
  expect(await s.positions("terra1a")).toEqual([pos(big(11), NOW + 1, false)]);
  expect(await s.allPositions("terra1a")).toEqual([pos(big(11), NOW + 1, false)]);
  expect(await s.expiredPositions()).toEqual([pos(big(12), NOW - 1, true)]);
  expect(await s.allExpiredPositions()).toEqual([pos(big(12), NOW - 1, true)]);
  const total = (4n * B + 12n + BigInt(MAX)).toString();
  expect(await s.stakers()).toEqual([{ address: "terra1a", units: perClass, total, votingPower: big(13), positions: [pos(big(14), NOW + 1, false)] }]);
});

test("the test answers match the response schema, and no field is optional or nullable", () => {
  for (const [name, answer] of Object.entries(answers)) checkResponse(name, answer);
  for (const [name, schema] of Object.entries<any>(idl.responses)) {
    expect(JSON.stringify(schema), name).not.toContain('"null"');
    for (const part of [schema, ...Object.values<any>(schema.definitions ?? {})])
      if (part.properties) expect([...(part.required ?? [])].sort(), name).toEqual(Object.keys(part.properties).sort());
  }
});

test("every query matches the schema", async () => {
  const n = node({ smart: answers });
  const s = client(n.fetch).juris.staking;
  await Promise.all([s.config(), s.totals(), s.userInfo("a"), s.userRewards("a"), s.rewardDenoms(), s.votingPower("a"), s.votingPower("a", { height: 7 }), s.totalVotingPower(),
    s.totalVotingPower({ height: 7 }), s.positions("a"), s.positions("a", { startAfter: B, limit: 5 }), s.allPositions("a"), s.expiredPositions(),
    s.expiredPositions({ startAfter: [NOW, B.toString()], limit: 5 }), s.allExpiredPositions(), s.stakers()]);
  const queries = n.calls.filter((c) => c.kind === "smart").map((c) => c.msg);
  expect(new Set(queries.map((q) => Object.keys(q)[0])).size).toBe(Object.keys(answers).length);
  for (const q of queries) {
    checkQuery(q);
    expect(JSON.stringify(q)).not.toContain("null");
  }
  expect(queries).toContainEqual({ voting_power_at_height: { address: "a" } });
  expect(queries).toContainEqual({ total_power_at_height: { height: 7 } });
  expect(queries).toContainEqual({ positions_by_owner: { owner: "a", start_after: B.toString(), limit: 5 } });
  expect(queries).toContainEqual({ expired_positions: { start_after: [NOW, B.toString()], limit: 5 } });
});

test.each(["1e21", "1.5", "-1", "", 5, null])("amount %j from the node is refused", async (amount) => {
  await expect(client(node({ smart: { user_rewards: [{ denom: uluna, amount }] } }).fetch).juris.staking.userRewards("a")).rejects.toBeInstanceOf(QueryError);
});
test.each([2 ** 53, -1, 1.5, "1"])("release %j from the node is refused", async (release) => {
  await expect(client(node({ smart: { expired_positions: [{ ...position(1), release }] } }).fetch).juris.staking.expiredPositions()).rejects.toBeInstanceOf(QueryError);
});
test.each([[4], [6], [0]])("%i units are refused", async (length) => {
  const bad = { ...answers.totals, units: Array.from({ length }, () => "1") };
  await expect(client(node({ smart: { totals: bad } }).fetch).juris.staking.totals()).rejects.toBeInstanceOf(QueryError);
});
test("a changed options object has no effect after the call", async () => {
  const options = { limit: 5 };
  const n = node({ smart: answers });
  const pending = client(n.fetch).juris.staking.positions("a", options);
  options.limit = 0;
  await pending;
  expect(n.calls.at(-1)!.msg.positions_by_owner.limit).toBe(5);
});

test("expiry uses block time, not the local clock", async () => {
  vi.useFakeTimers({ now: (NOW + 86_400) * 1000, toFake: ["Date"] });
  try {
    const n = node({ smart: { positions_by_owner: [position(1, "a", NOW - 1), position(2, "a", NOW), position(3, "a", NOW + 1)] } });
    for (const read of ["positions", "allPositions"] as const) expect((await client(n.fetch).juris.staking[read]("a")).map((p) => p.expired)).toEqual([true, true, false]);
  } finally {
    vi.useRealTimers();
  }
});

test("all pages of an owner in order, ids exact, block time once", async () => {
  const base = 9007199254740993n;
  const all = Array.from({ length: 205 }, (_, i) => position(base + BigInt(i)));
  const page = ({ start_after, limit }: any) => {
    const from = start_after === undefined ? 0 : all.findIndex((p) => p.id === start_after) + 1;
    return all.slice(from, from + limit);
  };
  const n = node({ smart: { positions_by_owner: page } });
  const rows = await client(n.fetch).juris.staking.allPositions("terra1a");
  expect(rows.map((r) => r.id)).toEqual(all.map((p) => p.id));
  expect(n.count("latest")).toBe(1);
  expect(n.count("positions_by_owner")).toBe(3);
});

test("all expired positions page by release and id", async () => {
  const all = Array.from({ length: 101 }, (_, i) => position(i + 1, "a", NOW - 200 + i));
  const n = node({ smart: { expired_positions: ({ start_after }: any) => all.slice(start_after ? all.findIndex((p) => p.id === start_after[1]) + 1 : 0).slice(0, 100) } });
  expect(await client(n.fetch).juris.staking.allExpiredPositions()).toHaveLength(101);
  expect(n.calls[1]!.msg.expired_positions.start_after).toEqual([NOW - 101, "100"]);
});

test("recorded legacy answers are rejected", async () => {
  const s = client(node({ smart: { user_info: () => json(fixture("legacy-user-info")), user_rewards: () => json(fixture("legacy-user-rewards")) } }).fetch).juris.staking;
  await expect(s.userInfo("a")).rejects.toBeInstanceOf(QueryError);
  await expect(s.userRewards("a")).rejects.toBeInstanceOf(QueryError);
});

test("a numeric id from the node is rejected", async () => {
  const s = client(node({ smart: { expired_positions: [{ ...position(1), id: 1 }] } }).fetch).juris.staking;
  await expect(s.expiredPositions()).rejects.toBeInstanceOf(QueryError);
});

test.each([0, 101, 1.5])("limit %s is rejected before a request", async (limit) => {
  const n = node();
  await expect(client(n.fetch).juris.staking.positions("a", { limit })).rejects.toBeInstanceOf(InvalidInputError);
  expect(n.calls).toHaveLength(0);
});
