import { QueryError } from "../../errors.js";
import type { Lcd, RequestOptions } from "../../transport/lcd.js";
import type { Phase } from "./generated.js";
import type { StakingState } from "./types.js";

const STATE_BY_PHASE: Record<Phase, StakingState> = {
  reset: "migrating",
  convert_tiered: "migrating",
  convert_bonded: "migrating",
  collect_stakers: "migrating",
  settle: "migrating",
  snapshot: "migrating",
  credit: "migrating",
  reconcile: "migrating",
  live: "live",
  failed: "failed",
};

/** cw2 names of the staking contract. The vesting contracts share the legacy query type, so the error alone is not enough. */
const CONTRACT_NAMES = ["crates.io:juris-staking", "crates.io:juris-staking-v2"];

function isLegacyError(error: unknown): boolean {
  return (
    error instanceof QueryError &&
    error.message.includes("jp_external::staking::msg::QueryMsg") &&
    error.message.includes("unknown variant `migration_status`")
  );
}

export async function readState(lcd: Lcd, staking: string, options: RequestOptions = {}): Promise<StakingState> {
  let answer: unknown;
  try {
    answer = await lcd.smart(staking, { migration_status: {} }, options);
  } catch (error) {
    if (!isLegacyError(error)) throw error;
    await checkContractName(lcd, staking, options);
    // Going Live freezes the legacy code, so a rollback after Live leaves a contract that rejects every action.
    const frozen = await lcd.raw(staking, "maintenance_mode", options);
    if (frozen === "true") return "failed";
    if (frozen === "false" || frozen === null) return "legacy";
    throw new QueryError("unexpected maintenance_mode");
  }
  if (typeof answer !== "object" || answer === null || !Object.prototype.hasOwnProperty.call(answer, "phase")) throw new QueryError("migration_status has no phase");
  const { phase } = answer as { phase: unknown };
  if (typeof phase !== "string" || !Object.prototype.hasOwnProperty.call(STATE_BY_PHASE, phase)) throw new QueryError("unknown migration phase");
  return STATE_BY_PHASE[phase as Phase];
}

async function checkContractName(lcd: Lcd, staking: string, options: RequestOptions): Promise<void> {
  const info = await lcd.raw(staking, "contract_info", options);
  let name: unknown;
  try {
    name = info === null ? undefined : (JSON.parse(info) as { contract?: unknown } | null)?.contract;
  } catch {
    name = undefined;
  }
  if (!CONTRACT_NAMES.includes(name as string)) throw new QueryError("the configured address is not the Juris staking contract");
}
