// Generated from schema/juris-staking-v2.json by scripts/generate-types.mjs. Do not edit.

/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "Uint128".
 */
export type Uint128 = string;
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "Tier".
 */
export type Tier = "unbonding" | "bronze" | "silver" | "gold";
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "ExecuteMsg".
 */
export type ExecuteMsg =
  | {
      unstake: {
        amount: Uint128;
      };
    }
  | {
      elevate: {
        amount: Uint128;
        id?: string | null;
        to_tier: Tier;
      };
    }
  | {
      release: {
        ids: string[];
      };
    }
  | {
      withdraw_released: {
        limit?: number | null;
      };
    }
  | {
      claim: {
        denoms?: string[] | null;
      };
    };
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "QueryMsg".
 */
export type QueryMsg =
  | {
      config: {};
    }
  | {
      totals: {};
    }
  | {
      user_info: {
        address: string;
      };
    }
  | {
      positions_by_owner: {
        limit?: number | null;
        owner: string;
        start_after?: string | null;
      };
    }
  | {
      stakers: {
        limit?: number | null;
        start_after?: string | null;
      };
    }
  | {
      positions: {
        limit?: number | null;
        start_after?: string | null;
      };
    }
  | {
      expired_positions: {
        limit?: number | null;
        /**
         * @minItems 2
         * @maxItems 2
         */
        start_after?: [number, string] | null;
      };
    }
  | {
      user_rewards: {
        address: string;
      };
    }
  | {
      reward_denoms: {};
    }
  | {
      voting_power_at_height: {
        address: string;
        height?: number | null;
      };
    }
  | {
      total_power_at_height: {
        height?: number | null;
      };
    }
  | {
      migration_status: {};
    };
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "Cw20HookMsg".
 */
export type Cw20HookMsg = {
  stake: {
    tier?: Tier | null;
  };
};
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "Addr".
 */
export type Addr = string;
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "AssetInfo".
 */
export type AssetInfo =
  | {
      token: {
        contract_addr: string;
      };
    }
  | {
      native_token: {
        denom: string;
      };
    };
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "ExpiredPositionsQueryResponse".
 */
export type ExpiredPositionsQueryResponse = Position[];
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "Phase".
 */
export type Phase =
  | "reset"
  | "convert_tiered"
  | "convert_bonded"
  | "collect_stakers"
  | "settle"
  | "snapshot"
  | "credit"
  | "reconcile"
  | "live"
  | "failed";
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "PositionsQueryResponse".
 */
export type PositionsQueryResponse = Position[];
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "PositionsByOwnerQueryResponse".
 */
export type PositionsByOwnerQueryResponse = Position[];
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "RewardDenomsQueryResponse".
 */
export type RewardDenomsQueryResponse = AssetInfo[];
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "StakersQueryResponse".
 */
export type StakersQueryResponse = StakerResponse[];
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "UserRewardsQueryResponse".
 */
export type UserRewardsQueryResponse = RewardAmount[];

export interface StakingV2Schema {}
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "ConfigQueryResponse".
 */
export interface ConfigQueryResponse {
  admin: Addr;
  asset: AssetInfo;
  drip_window: number;
  epoch: number;
  max_positions: number;
  min_position: Uint128;
  /**
   * @minItems 4
   * @maxItems 4
   */
  power_multiplier: [number, number, number, number];
  power_reduction: number;
  /**
   * @minItems 4
   * @maxItems 4
   */
  release_times: [number, number, number, number];
  reward_denoms: AssetInfo[];
  /**
   * @minItems 4
   * @maxItems 4
   */
  reward_multiplier: [number, number, number, number];
}
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "Position".
 */
export interface Position {
  amount: Uint128;
  id: string;
  owner: Addr;
  release: number;
  tier: Tier;
}
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "MigrationStatusQueryResponse".
 */
export interface MigrationStatusQueryResponse {
  phase: Phase;
  [k: string]: unknown;
}
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "StakerResponse".
 */
export interface StakerResponse {
  address: Addr;
  /**
   * @minItems 5
   * @maxItems 5
   */
  units: [Uint128, Uint128, Uint128, Uint128, Uint128];
  voting_power: Uint128;
}
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "TotalPowerAtHeightQueryResponse".
 */
export interface TotalPowerAtHeightQueryResponse {
  height: number;
  power: Uint128;
}
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "TotalsQueryResponse".
 */
export interface TotalsQueryResponse {
  total_principal: Uint128;
  /**
   * @minItems 5
   * @maxItems 5
   */
  units: [Uint128, Uint128, Uint128, Uint128, Uint128];
  voting_power: Uint128;
}
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "UserInfoQueryResponse".
 */
export interface UserInfoQueryResponse {
  bonded: Uint128;
  open_positions: number;
  /**
   * @minItems 5
   * @maxItems 5
   */
  units: [Uint128, Uint128, Uint128, Uint128, Uint128];
  voting_power: Uint128;
}
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "RewardAmount".
 */
export interface RewardAmount {
  amount: Uint128;
  denom: AssetInfo;
}
/**
 * This interface was referenced by `StakingV2Schema`'s JSON-Schema
 * via the `definition` "VotingPowerAtHeightQueryResponse".
 */
export interface VotingPowerAtHeightQueryResponse {
  height: number;
  power: Uint128;
}
