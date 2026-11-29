import type { AssetInfo, Tier } from "./generated.js";

export type { AssetInfo, Tier } from "./generated.js";
export type { UintInput } from "./uint.js";

/** `legacy` is the old staking code. `failed` includes old code that was frozen by a rollback after Live. */
export type StakingState = "legacy" | "migrating" | "failed" | "live";

/** Tiers a staker can stake or elevate into. */
export type LockTier = Exclude<Tier, "unbonding">;

/** One value per weight class. */
export interface PerClass<T> {
  bonded: T;
  unbonding: T;
  bronze: T;
  silver: T;
  gold: T;
}

/** One value per tier, without bonded stake. */
export interface PerTier<T> {
  unbonding: T;
  bronze: T;
  silver: T;
  gold: T;
}

export interface StakingConfig {
  admin: string;
  asset: AssetInfo;
  /** Bonded stake weighs 1. */
  rewardMultiplier: PerTier<number>;
  /** Bonded stake weighs 1. */
  powerMultiplier: PerTier<number>;
  /** Lock duration in seconds. */
  releaseTimes: PerTier<number>;
  powerReduction: number;
  rewardDenoms: AssetInfo[];
  dripWindow: number;
  epoch: number;
  minPosition: string;
  maxPositions: number;
}

export interface StakingTotals {
  units: PerClass<string>;
  totalPrincipal: string;
  votingPower: string;
}

export interface UserInfo {
  bonded: string;
  units: PerClass<string>;
  openPositions: number;
  votingPower: string;
}

export interface StakingPosition {
  /** u128, kept as a string. */
  id: string;
  owner: string;
  amount: string;
  tier: Tier;
  /** Release time in unix seconds. */
  release: number;
  /** Whether the position can be released, judged by block time. */
  expired: boolean;
}

export interface Reward {
  denom: AssetInfo;
  amount: string;
}

export interface VotingPower {
  power: string;
  height: number;
}

export interface Staker {
  address: string;
  units: PerClass<string>;
  /** Sum of all units. */
  total: string;
  votingPower: string;
  positions: StakingPosition[];
}

/** Cursor of the expired positions: release time and id of the last position read. */
export type ExpiredCursor = [release: number, id: string];

export interface Coin {
  denom: string;
  amount: string;
}

/** A contract execution for the app's own wallet code to sign and send. */
export interface ExecuteMessage {
  contract: string;
  msg: Record<string, unknown>;
  funds: Coin[];
}
