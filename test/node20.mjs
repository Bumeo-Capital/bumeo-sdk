// The built package on the oldest supported Node, with a fake node.
import assert from "node:assert";
import { createBumeoClient } from "../dist/index.js";

const answer = (data) => new Response(JSON.stringify(data));
const fetch = async (url) => answer(url.includes("blocks") ? { block: { header: { time: "2026-12-01T00:00:00Z" } } } : { data: url.includes("eyJtaWdy") ? { phase: "live" } : [] });
const { staking } = createBumeoClient({ fetch }).juris;
assert.equal(await staking.state(), "live");
assert.deepEqual(await staking.stakers(), []);
assert.deepEqual((await staking.messages.claim()).msg, { claim: {} });
console.log("ok", process.version);
