import { expect, test } from "vitest";
import { ConfigurationError, createBumeoClient, NETWORKS } from "../../src/index";
import { client, live, node, STAKING, TOKEN } from "./node";

const hang = () => new Promise<Response>(() => {});

test("defaults to columbus-5", async () => {
  const n = node({ smart: { migration_status: live } });
  await createBumeoClient({ fetch: n.fetch }).juris.staking.state();
  expect(n.calls[0]!.url.startsWith(NETWORKS["columbus-5"]!.lcd)).toBe(true);
  expect(n.calls[0]!.contract).toBe("terra1rta0rnaxz9ww6hnrj9347vdn66gkgxcmcwgpm2jj6qulv8adc52s95qa5y");
  expect(NETWORKS["columbus-5"]!.juris.token).toBe("terra1vhgq25vwuhdhn9xjll0rhl2s67jzw78a4g2t78y5kz89q9lsdskq2pxcj2");
});

test("AE4: an unknown chain needs every value and the error names the missing one", () => {
  expect(() => createBumeoClient({ chainId: "localterra", lcd: "http://x", juris: { staking: STAKING } })).toThrow(/juris\.token/);
  expect(() => createBumeoClient({ chainId: "localterra" })).toThrow(ConfigurationError);
  expect(() => createBumeoClient({ chainId: "toString" })).toThrow(ConfigurationError);
  expect(createBumeoClient({ chainId: "localterra", lcd: "http://x", juris: { staking: STAKING, token: TOKEN } }).chainId).toBe("localterra");
});

test("overrides a built-in value", async () => {
  const n = node({ smart: { migration_status: live } });
  await createBumeoClient({ lcd: "http://own/", fetch: n.fetch }).juris.staking.state();
  expect(n.calls[0]!.url.startsWith("http://own/cosmwasm/")).toBe(true);
});

test("namespaces are reused per client and not shared between clients", () => {
  const a = client(node().fetch);
  const b = client(node().fetch);
  expect(a.juris.staking).toBe(a.juris.staking);
  expect(a.juris.staking).not.toBe(b.juris.staking);
});

test("another namespace leaves staking calls unchanged", async () => {
  const n = node({ smart: { migration_status: live } });
  const extended = Object.assign(client(n.fetch), { lsf: {} });
  expect(await extended.juris.staking.state()).toBe("live");
});

test("overrides a built-in address", async () => {
  const n = node({ smart: { migration_status: live } });
  const { messages } = createBumeoClient({ fetch: n.fetch, juris: { staking: STAKING, token: TOKEN } }).juris.staking;
  const message = await messages.stake({ amount: "1" });
  expect(n.calls[0]!.contract).toBe(STAKING);
  expect(message.contract).toBe(TOKEN);
});

test("built-in networks cannot be changed", () => {
  expect(() => ((NETWORKS["columbus-5"] as any).juris.token = "x")).toThrow();
  expect(() => ((NETWORKS["columbus-5"] as any).lcd = "x")).toThrow();
});

test.each([`${STAKING}\n`, ` ${STAKING}`, "terra1short", `${STAKING}/x`])("address %j is refused", (staking) => {
  expect(() => createBumeoClient({ juris: { staking } })).toThrow(ConfigurationError);
});

test.each([0, -1, 1.5, NaN, Infinity, 2 ** 31])("timeout %s is refused", (timeoutMs) => {
  expect(() => createBumeoClient({ timeoutMs })).toThrow(ConfigurationError);
});

test("the timeout ends a request even when fetch ignores the signal", async () => {
  await expect(createBumeoClient({ fetch: hang, timeoutMs: 10 }).juris.staking.state()).rejects.toThrow(/no answer within 10 ms/);
});

test("a replaced fetch is called without a receiver", async () => {
  const n = node({ smart: { migration_status: live } });
  let receiver: unknown = "unset";
  const fetch = function (this: unknown, url: string, init: any) {
    receiver = this;
    return n.fetch(url, init);
  };
  await createBumeoClient({ fetch }).juris.staking.state();
  expect(receiver).toBeUndefined();
});

test("uses the global fetch by default", async () => {
  const original = globalThis.fetch;
  const n = node({ smart: { migration_status: live } });
  globalThis.fetch = n.fetch as typeof fetch;
  try {
    expect(await createBumeoClient().juris.staking.state()).toBe("live");
  } finally {
    globalThis.fetch = original;
  }
});
