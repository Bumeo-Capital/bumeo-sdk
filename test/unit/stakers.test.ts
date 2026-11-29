import { expect, test } from "vitest";
import { ConnectionError, QueryError } from "../../src/index";
import { client, json, node, NOW, position } from "./node";

const addr = (i: number) => `terra1${String(i).padStart(5, "0")}`;
const staker = (address: string, units = ["1", "0", "0", "0", "0"]) => ({ address, units, voting_power: "1" });
const pages = (rows: any[], key: (r: any) => string) => ({ start_after, limit }: any) => {
  const from = start_after === undefined ? 0 : rows.findIndex((r) => key(r) === start_after) + 1;
  return rows.slice(from, from + limit);
};
const chain = (stakers: any[], positions: any[]) => node({ smart: { stakers: pages(stakers, (r) => r.address), positions: pages(positions, (r) => r.id) } });

test.each([[0, 1], [1, 1], [100, 2], [101, 2], [450, 5]])("%i stakers need %i pages", async (count, expected) => {
  const n = chain(Array.from({ length: count }, (_, i) => staker(addr(i))), []);
  const rows = await client(n.fetch).juris.staking.stakers();
  expect(rows).toHaveLength(count);
  expect(n.count("stakers")).toBe(expected);
});

test("rehearsal scale takes 21 pages", async () => {
  const n = chain(Array.from({ length: 450 }, (_, i) => staker(addr(i))), Array.from({ length: 1508 }, (_, i) => position(i + 1, addr(i % 450))));
  const rows = await client(n.fetch).juris.staking.stakers();
  expect(n.count("stakers") + n.count("positions")).toBe(21);
  expect(n.count("latest")).toBe(1);
  expect(rows.reduce((sum, r) => sum + r.positions.length, 0)).toBe(1508);
});

test("sorts by exact totals, then by address", async () => {
  const big = 9007199254740993n;
  const n = chain([staker("a", [`${big - 1n}`, "0", "0", "0", "0"]), staker("b", ["0", "0", "0", "0", `${big}`]), staker("c", ["1", "1", "1", "1", "1"]), staker("d", ["5", "0", "0", "0", "0"])], []);
  const rows = await client(n.fetch).juris.staking.stakers();
  expect(rows.map((r) => r.address)).toEqual(["b", "a", "c", "d"]);
  expect(rows.slice(0, 2).map((r) => r.total)).toEqual([`${big}`, `${big - 1n}`]);
});

test("keeps units per class and release dates, and drops positions without a staker", async () => {
  const n = chain([staker("a", ["1", "0", "0", "3", "5"]), staker("b")], [position(1, "a", NOW - 1), { ...position(2, "a", NOW + 9), tier: "silver" }, position(3, "gone")]);
  const [a, b] = await client(n.fetch).juris.staking.stakers();
  expect(a).toMatchObject({ total: "9", units: { bonded: "1", unbonding: "0", bronze: "0", silver: "3", gold: "5" } });
  expect(a!.positions.map((p) => [p.id, p.tier, p.release, p.expired])).toEqual([["1", "gold", NOW - 1, true], ["2", "silver", NOW + 9, false]]);
  expect(b!.positions).toEqual([]);
});

test("a page that does not advance is an error", async () => {
  const page = Array.from({ length: 100 }, (_, i) => staker(addr(i)));
  await expect(client(node({ smart: { stakers: page } }).fetch).juris.staking.stakers()).rejects.toBeInstanceOf(QueryError);
});

test("a failed page rejects the whole list", async () => {
  const n = node({ smart: { stakers: ({ start_after }: any) => (start_after ? json("x", 502) : Array.from({ length: 100 }, (_, i) => staker(addr(i)))) } });
  await expect(client(n.fetch).juris.staking.stakers()).rejects.toBeInstanceOf(ConnectionError);
});

test("an abort between pages stops further requests", async () => {
  const controller = new AbortController();
  const n = node({ smart: { stakers: () => (controller.abort("stop"), Array.from({ length: 100 }, (_, i) => staker(addr(i)))) } });
  await expect(client(n.fetch).juris.staking.stakers({ signal: controller.signal })).rejects.toBe("stop");
  expect(n.count("stakers")).toBe(1);
});
