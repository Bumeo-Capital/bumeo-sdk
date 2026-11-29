// Runs the six actions on a Juris localnet (juris-protocol: scripts/localnet) with SDK messages.
// Environment: LOCALNET_MNEMONIC (a funded test actor), LOCALNET_JURIS (the JURIS cw20), and either
// STAKING_V2_WASM (path) or STAKING_V2_CODE_ID. Optional: LOCALNET_RPC, LOCALNET_LCD, LOCALNET_FAUCET.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { SigningCosmWasmClient } from "@cosmjs/cosmwasm-stargate";
import { stringToPath } from "@cosmjs/crypto";
import { GasPrice } from "@cosmjs/stargate";
import { DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";
import { beforeAll, expect, test } from "vitest";
import { createBumeoClient, type ExecuteMessage, type JurisStaking } from "../../src/index";

const env = process.env;
const rpc = env.LOCALNET_RPC ?? "http://127.0.0.1:26657";
const lcd = env.LOCALNET_LCD ?? "http://127.0.0.1:1317";
const faucet = env.LOCALNET_FAUCET ?? "http://127.0.0.1:8090";
const source = JSON.parse(readFileSync(new URL("../../schema/source.json", import.meta.url), "utf8"));

let chain: SigningCosmWasmClient;
let me: string;
let staking: JurisStaking;

async function send({ contract, msg, funds }: ExecuteMessage) {
  return chain.execute(me, contract, msg, 3, undefined, funds);
}

beforeAll(async () => {
  const token = env.LOCALNET_JURIS!;
  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(env.LOCALNET_MNEMONIC!, { prefix: "terra", hdPaths: [stringToPath("m/44'/330'/0'/0/0")] });
  me = (await wallet.getAccounts())[0]!.address;
  chain = await SigningCosmWasmClient.connectWithSigner(rpc, wallet, { gasPrice: GasPrice.fromString("28.325uluna"), broadcastPollIntervalMs: 300 });
  let codeId = Number(env.STAKING_V2_CODE_ID);
  let checksum: string;
  if (env.STAKING_V2_WASM) {
    const wasm = readFileSync(env.STAKING_V2_WASM);
    checksum = createHash("sha256").update(wasm).digest("hex");
    codeId = (await chain.upload(me, wasm, 1.5)).codeId;
  } else checksum = (await chain.getCodeDetails(codeId)).checksum;
  console.log(`staking-v2 code ${codeId} sha256 ${checksum}`);
  if (source.wasm_sha256) expect(checksum).toBe(source.wasm_sha256);
  const init = {
    asset: { token: { contract_addr: token } }, reward_multiplier: [0, 3, 6, 12], power_multiplier: [0, 3, 6, 12], release_times: [5, 10, 15, 20],
    power_reduction: 1, reward_denoms: [{ native_token: { denom: "uluna" } }], drip_window: 20, epoch: 5, min_position: "1000000", max_positions: 5,
  };
  const { contractAddress } = await chain.instantiate(me, codeId, init, "bumeo-sdk test", 1.5);
  const response = await fetch(`${faucet}/fund`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: me, asset: "JURIS", amount: "1000000000" }) });
  expect(response.ok, await response.text()).toBe(true);
  staking = createBumeoClient({ chainId: "localterra", lcd, juris: { staking: contractAddress, token } }).juris.staking;
}, 120_000);

async function until<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  for (const end = Date.now() + 90_000; ; await new Promise((r) => setTimeout(r, 1000))) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() > end) throw new Error(`timed out: ${JSON.stringify(value)}`);
  }
}

test("all actions, reads and the staker list", async () => {
  const m = staking.messages;
  expect(await staking.state()).toBe("live");
  expect((await staking.config()).releaseTimes.gold).toBe(20);

  await send(await m.stake({ amount: "50000000" }));
  await send(await m.stake({ amount: "10000000", tier: "bronze" }));
  await send(await m.unstake({ amount: 5_000_000n }));
  await send(await m.elevate({ amount: "5000000", toTier: "gold" }));
  const user = await staking.userInfo(me);
  expect(user).toMatchObject({ bonded: "40000000", openPositions: 3 });
  expect(user.units).toEqual({ bonded: "40000000", unbonding: "5000000", bronze: "10000000", silver: "0", gold: "5000000" });

  const [staker, ...others] = await staking.stakers();
  expect(others).toEqual([]);
  expect(staker).toMatchObject({ address: me, total: "60000000", units: user.units, votingPower: user.votingPower });
  expect(staker!.positions).toHaveLength(3);
  expect((await staking.totals()).totalPrincipal).toBe("60000000");
  expect(BigInt((await staking.totalVotingPower()).power)).toBeGreaterThan(0n);

  const unbonding = staker!.positions.find((p) => p.tier === "unbonding")!;
  await until(() => staking.positions(me), (ps) => ps.find((p) => p.id === unbonding.id)!.expired);
  await send(await m.release({ ids: [unbonding.id] }));
  expect((await staking.allPositions(me)).map((p) => p.id)).not.toContain(unbonding.id);

  const bronze = (await staking.positions(me)).find((p) => p.tier === "bronze")!;
  await send(await m.elevate({ amount: bronze.amount, toTier: "silver", id: bronze.id }));
  expect((await staking.userInfo(me)).units.silver).toBe("10000000");

  await chain.sendTokens(me, await contractOf(), [{ denom: "uluna", amount: "100000000" }], 2);
  await send(await m.claim()); // the contract notices new rewards on the next action
  await until(() => staking.userRewards(me), (r) => r.some((x) => x.amount !== "0"));
  await send(await m.claim({ assets: await staking.rewardDenoms() }));
  await send(await m.claim());

  await until(() => staking.allPositions(me), (ps) => ps.every((p) => p.expired));
  expect((await staking.allExpiredPositions()).length).toBe((await staking.allPositions(me)).length);
  await send(await m.withdrawReleased());
  expect(await staking.allPositions(me)).toEqual([]);
  expect(await staking.userInfo(me)).toMatchObject({ bonded: "40000000", openPositions: 0 });
}, 240_000);

const contractOf = async () => (await staking.messages.claim()).contract;
