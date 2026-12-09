# API draft

A draft until 0.0.1. Types of the Juris product are exported with the prefix `Juris`, for example `JurisStakingPosition`.

```ts
import { createBumeoClient } from "@bumeo/sdk";

const client = createBumeoClient(); // columbus-5
const { staking } = client.juris;
```

Options: `chainId`, `lcd`, `juris.staking`, `juris.token`, `fetch`, `timeoutMs`. A chain that is not built in needs `lcd`, `juris.staking` and `juris.token`. Every call takes an optional `signal` in its last argument. A request times out after 15 seconds (`timeoutMs`, 1 to 2147483647). Consumers need the DOM types, or `@types/node`, for `Response` and `AbortSignal`.

## State

`staking.state()` returns `"legacy"`, `"migrating"`, `"failed"` or `"live"`.

| State | What a frontend does |
|---|---|
| `legacy`, `migrating`, `failed` | shows staking as unavailable |
| `live` | uses the SDK |

columbus-5 has been `live` since 2026-12-07. `legacy` now only means a contract that still runs the old code, for example on another network.

`failed` includes old code that was frozen by a rollback after Live. A node that cannot be reached throws `ConnectionError` and is never a state. Ask again while the page stays open.

## Reads

Use them while the state is `live`. Amounts and ids are decimal strings. Times are unix seconds.

| Call | Returns |
|---|---|
| `config()` | multipliers, lock durations, limits, reward denoms |
| `totals()` | units per class, principal, voting power |
| `userInfo(address)` | bonded, units per class, open positions, voting power |
| `positions(owner, { startAfter, limit })`, `allPositions(owner)` | positions with `expired`, judged by block time |
| `expiredPositions({ startAfter, limit })`, `allExpiredPositions()` | releasable positions of all owners |
| `userRewards(address)` | claimable amount per asset |
| `rewardDenoms()` | reward assets |
| `votingPower(address, { height })`, `totalVotingPower({ height })` | power and its height |
| `stakers()` | every staker, with the open positions of each, largest total first. Includes stakers without positions. |

`limit` is 1 to 100. The cursor of `positions` is the last id. The cursor of `expiredPositions` is `[release, id]` of the last position. Lists that read several pages may mix block heights, and `stakers()` is complete only while the state is `live`.

In `stakers()`, amounts and positions can therefore briefly disagree.

## Messages

Each call checks its input, reads the state, and throws `NotLiveError` unless it is `live`. The result is plain data: `{ contract, msg, funds }`. `funds` is always empty in this version. The app estimates gas, signs and sends it.

```ts
const { contract, msg, funds } = await staking.messages.stake({ amount: "1000000", tier: "gold" });
```

| Call | Input |
|---|---|
| `stake` | `amount`, optional `tier`. The message goes to the JURIS token. |
| `unstake` | `amount` |
| `elevate` | `amount`, `toTier`, optional `id` of a position |
| `release` | `ids`, 1 to 30 |
| `withdrawReleased` | optional `limit` |
| `claim` | optional `assets`, as `userRewards` and `rewardDenoms` return them |

Amounts and ids are decimal strings or `bigint`. A `number` is rejected.

## Limits of the Live check

The check asks one node, so it can only be as current as that node. A node that lags or lies can show an old state. The contract rejects actions while it is migrating, failed or frozen, so a message built on an old answer fails on chain.

## Errors

All extend `BumeoError`.

| Error | Meaning |
|---|---|
| `ConfigurationError` | a value is missing for the network |
| `InvalidInputError` | an argument is invalid, no request was sent |
| `ConnectionError` | the node failed or could not be reached, with `status` if there was one |
| `QueryError` | the contract rejected the query or answered in an unknown shape, with the gRPC `code` if there was one |
| `NotLiveError` | the contract is not Live, with its `state` |

An aborted call rejects with the signal's reason.
