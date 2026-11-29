import { InvalidInputError, QueryError } from "../../errors.js";
import type { Lcd, RequestOptions } from "../../transport/lcd.js";
import type { AssetInfo, ConfigQueryResponse, Position, QueryMsg, RewardAmount, StakerResponse, TotalPowerAtHeightQueryResponse, TotalsQueryResponse, UserInfoQueryResponse, VotingPowerAtHeightQueryResponse } from "./generated.js";
import { asset, int, list, obj, perClass, perTier, str, tier, uintStr } from "./shape.js";
import type { ExpiredCursor, PerClass, Reward, Staker, StakingConfig, StakingPosition, StakingTotals, UserInfo, VotingPower } from "./types.js";
import { uint, type UintInput } from "./uint.js";

/** The contract's page cap. A shorter page is the last one. */
export const PAGE = 100;
/** Far above any real list. Stops a node that never ends one. */
const MAX_PAGES = 1000;

export interface PageOptions extends RequestOptions {
  limit?: number | undefined;
}

type RawPosition = Omit<StakingPosition, "expired">;

function position(value: unknown): RawPosition {
  const p = obj<Position>(value, "position");
  return {
    id: uintStr(p.id, "position id"),
    owner: str(p.owner, "position owner"),
    amount: uintStr(p.amount, "position amount"),
    tier: tier(p.tier, "position tier"),
    release: int(p.release, "position release"),
  };
}

function withExpiry(p: RawPosition, now: number): StakingPosition {
  return { ...p, expired: p.release <= now };
}

function checkLimit(limit: number | undefined): void {
  if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= PAGE)) throw new InvalidInputError(`limit must be 1 to ${PAGE}`);
}

function checkHeight(height: number | undefined): void {
  if (height !== undefined && !(Number.isSafeInteger(height) && height >= 0)) throw new InvalidInputError("height must be a block height");
}

/** Reads pages until one is short. A repeated entry means the cursor does not advance. */
async function allPages<T>(page: (last: T | undefined) => Promise<T[]>, key: (row: T) => string): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  for (let count = 0; count < MAX_PAGES; count++) {
    const next = await page(rows[rows.length - 1]);
    for (const row of next) {
      if (seen.has(key(row))) throw new QueryError("the staking contract repeated an entry across pages");
      seen.add(key(row));
      rows.push(row);
    }
    if (next.length < PAGE) return rows;
  }
  throw new QueryError("the list does not end");
}

export class Reads {
  readonly #lcd: Lcd;
  readonly #staking: string;

  constructor(lcd: Lcd, staking: string) {
    this.#lcd = lcd;
    this.#staking = staking;
  }

  #query(msg: QueryMsg, options: RequestOptions): Promise<unknown> {
    return this.#lcd.smart(this.#staking, msg, options);
  }

  async config(options: RequestOptions = {}): Promise<StakingConfig> {
    const c = obj<ConfigQueryResponse>(await this.#query({ config: {} }, options), "config");
    return {
      admin: str(c.admin, "admin"),
      asset: asset(c.asset, "asset"),
      rewardMultiplier: perTier(c.reward_multiplier, "reward_multiplier", int),
      powerMultiplier: perTier(c.power_multiplier, "power_multiplier", int),
      releaseTimes: perTier(c.release_times, "release_times", int),
      powerReduction: int(c.power_reduction, "power_reduction"),
      rewardDenoms: list(c.reward_denoms, "reward_denoms").map((d) => asset(d, "reward denom")),
      dripWindow: int(c.drip_window, "drip_window"),
      epoch: int(c.epoch, "epoch"),
      minPosition: uintStr(c.min_position, "min_position"),
      maxPositions: int(c.max_positions, "max_positions"),
    };
  }

  async totals(options: RequestOptions = {}): Promise<StakingTotals> {
    const t = obj<TotalsQueryResponse>(await this.#query({ totals: {} }, options), "totals");
    return {
      units: perClass(t.units, "units", uintStr),
      totalPrincipal: uintStr(t.total_principal, "total_principal"),
      votingPower: uintStr(t.voting_power, "voting_power"),
    };
  }

  async userInfo(address: string, options: RequestOptions = {}): Promise<UserInfo> {
    const u = obj<UserInfoQueryResponse>(await this.#query({ user_info: { address } }, options), "user info");
    return {
      bonded: uintStr(u.bonded, "bonded"),
      units: perClass(u.units, "units", uintStr),
      openPositions: int(u.open_positions, "open_positions"),
      votingPower: uintStr(u.voting_power, "voting_power"),
    };
  }

  async userRewards(address: string, options: RequestOptions = {}): Promise<Reward[]> {
    return list(await this.#query({ user_rewards: { address } }, options), "user rewards").map((value) => {
      const r = obj<RewardAmount>(value, "reward");
      return { denom: asset(r.denom, "reward denom"), amount: uintStr(r.amount, "reward amount") };
    });
  }

  async rewardDenoms(options: RequestOptions = {}): Promise<AssetInfo[]> {
    return list(await this.#query({ reward_denoms: {} }, options), "reward denoms").map((d) => asset(d, "reward denom"));
  }

  async votingPower(address: string, options: RequestOptions & { height?: number | undefined } = {}): Promise<VotingPower> {
    checkHeight(options.height);
    const height = options.height === undefined ? {} : { height: options.height };
    return this.#power(await this.#query({ voting_power_at_height: { address, ...height } }, options));
  }

  async totalVotingPower(options: RequestOptions & { height?: number | undefined } = {}): Promise<VotingPower> {
    checkHeight(options.height);
    return this.#power(await this.#query({ total_power_at_height: options.height === undefined ? {} : { height: options.height } }, options));
  }

  #power(value: unknown): VotingPower {
    const p = obj<VotingPowerAtHeightQueryResponse & TotalPowerAtHeightQueryResponse>(value, "voting power");
    return { power: uintStr(p.power, "power"), height: int(p.height, "height") };
  }

  /** One page of a user's positions, in id order. */
  async positions(owner: string, options: PageOptions & { startAfter?: UintInput | undefined } = {}): Promise<StakingPosition[]> {
    options = { ...options };
    checkLimit(options.limit);
    const after = options.startAfter === undefined ? undefined : uint(options.startAfter, "startAfter");
    const now = await this.#lcd.latestBlockTime(options);
    return (await this.#ownerPage(owner, after, options.limit, options)).map((p) => withExpiry(p, now));
  }

  /** All positions of a user. */
  async allPositions(owner: string, options: RequestOptions = {}): Promise<StakingPosition[]> {
    options = { ...options };
    const now = await this.#lcd.latestBlockTime(options);
    const rows = await allPages<RawPosition>((last) => this.#ownerPage(owner, last?.id, PAGE, options), (p) => p.id);
    return rows.map((p) => withExpiry(p, now));
  }

  async #ownerPage(owner: string, after: string | undefined, limit: number | undefined, options: RequestOptions): Promise<RawPosition[]> {
    const msg = { owner, ...(after === undefined ? {} : { start_after: after }), ...(limit === undefined ? {} : { limit }) };
    return list(await this.#query({ positions_by_owner: msg }, options), "positions").map(position);
  }

  /** One page of expired, unreleased positions of all owners. */
  async expiredPositions(options: PageOptions & { startAfter?: ExpiredCursor | undefined } = {}): Promise<StakingPosition[]> {
    checkLimit(options.limit);
    const msg: { start_after?: ExpiredCursor; limit?: number } = {};
    if (options.startAfter) {
      const [release, id] = options.startAfter;
      if (!Number.isSafeInteger(release) || release < 0) throw new InvalidInputError("startAfter needs a release time");
      msg.start_after = [release, uint(id, "startAfter id")];
    }
    if (options.limit !== undefined) msg.limit = options.limit;
    return list(await this.#query({ expired_positions: msg }, options), "expired positions").map((p) => ({ ...position(p), expired: true }));
  }

  /** All expired, unreleased positions of all owners. */
  async allExpiredPositions(options: RequestOptions = {}): Promise<StakingPosition[]> {
    options = { ...options };
    return allPages<StakingPosition>(
      (last) => this.expiredPositions({ ...options, limit: PAGE, startAfter: last && [last.release, last.id] }),
      (p) => p.id,
    );
  }

  /**
   * Every staker, with the open positions of each, largest total first. Includes stakers without positions. The list is complete only while the contract is Live.
   * Pages may come from different block heights, so amounts and positions can briefly disagree.
   */
  async stakers(options: RequestOptions = {}): Promise<Staker[]> {
    options = { ...options };
    const now = await this.#lcd.latestBlockTime(options);
    const users = await allPages<{ address: string; units: PerClass<string>; votingPower: string }>(
      async (last) => list(await this.#query({ stakers: { ...(last ? { start_after: last.address } : {}), limit: PAGE } }, options), "stakers").map((value) => {
        const s = obj<StakerResponse>(value, "staker");
        return { address: str(s.address, "staker address"), units: perClass(s.units, "units", uintStr), votingPower: uintStr(s.voting_power, "voting_power") };
      }),
      (s) => s.address,
    );
    const positions = await allPages<RawPosition>(
      async (last) => list(await this.#query({ positions: { ...(last ? { start_after: last.id } : {}), limit: PAGE } }, options), "positions").map(position),
      (p) => p.id,
    );
    const byOwner = new Map<string, StakingPosition[]>();
    for (const p of positions) {
      const own = byOwner.get(p.owner);
      if (own) own.push(withExpiry(p, now));
      else byOwner.set(p.owner, [withExpiry(p, now)]);
    }
    return users
      .map((u) => ({ u, total: Object.values<string>(u.units as unknown as Record<string, string>).reduce((sum, v) => sum + BigInt(v), 0n) }))
      .sort((a, b) => (a.total === b.total ? (a.u.address < b.u.address ? -1 : 1) : a.total > b.total ? -1 : 1))
      .map(({ u, total }) => ({ ...u, total: total.toString(), positions: byOwner.get(u.address) ?? [] }));
  }
}
