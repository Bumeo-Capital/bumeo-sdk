import { InvalidInputError, NotLiveError } from "../../errors.js";
import { throwIfAborted, toBase64, type Lcd, type RequestOptions } from "../../transport/lcd.js";
import type { AssetInfo, Cw20HookMsg, ExecuteMsg } from "./generated.js";
import { readState } from "./state.js";
import type { ExecuteMessage, LockTier } from "./types.js";
import { positiveUint, uint, type UintInput } from "./uint.js";

/** The contract's batch limit for Release. */
export const MAX_RELEASE_BATCH = 30;

function checkInput(input: unknown): void {
  if (typeof input !== "object" || input === null) throw new InvalidInputError("input must be an object");
}

function lockTier(value: LockTier): LockTier {
  if (value !== "bronze" && value !== "silver" && value !== "gold") throw new InvalidInputError("tier must be bronze, silver or gold");
  return value;
}

/** The key the contract matches a claimed asset by. */
function assetKey(asset: AssetInfo): string {
  const { native_token, token } = (asset ?? {}) as { native_token?: { denom?: unknown }; token?: { contract_addr?: unknown } };
  const key = native_token ? native_token.denom : token?.contract_addr;
  if (typeof key !== "string" || !key) throw new InvalidInputError("assets must be reward assets as the reads return them");
  return key;
}

/** Builds messages. Each call checks its input, then that the contract is Live, and returns nothing otherwise. */
export class Messages {
  readonly #lcd: Lcd;
  readonly #staking: string;
  readonly #token: string;

  constructor(lcd: Lcd, staking: string, token: string) {
    this.#lcd = lcd;
    this.#staking = staking;
    this.#token = token;
  }

  async #live(message: ExecuteMessage, options: RequestOptions): Promise<ExecuteMessage> {
    const state = await readState(this.#lcd, this.#staking, options);
    if (state !== "live") throw new NotLiveError(state);
    throwIfAborted(options.signal);
    return message;
  }

  #execute(msg: ExecuteMsg, options: RequestOptions): Promise<ExecuteMessage> {
    return this.#live({ contract: this.#staking, msg: msg as Record<string, unknown>, funds: [] }, options);
  }

  /** Stakes JURIS, bonded or straight into a tier. The message goes to the JURIS token. */
  async stake(input: { amount: UintInput; tier?: LockTier | undefined }, options: RequestOptions = {}): Promise<ExecuteMessage> {
    checkInput(input);
    const amount = positiveUint(input.amount, "amount");
    const hook: Cw20HookMsg = { stake: input.tier === undefined ? {} : { tier: lockTier(input.tier) } };
    const msg = { send: { contract: this.#staking, amount, msg: toBase64(JSON.stringify(hook)) } };
    return this.#live({ contract: this.#token, msg, funds: [] }, options);
  }

  /** Moves bonded stake into an unbonding position. */
  async unstake(input: { amount: UintInput }, options: RequestOptions = {}): Promise<ExecuteMessage> {
    checkInput(input);
    return this.#execute({ unstake: { amount: positiveUint(input.amount, "amount") } }, options);
  }

  /** Moves bonded stake, or a position when `id` is set, into a higher tier. */
  async elevate(input: { amount: UintInput; toTier: LockTier; id?: UintInput | undefined }, options: RequestOptions = {}): Promise<ExecuteMessage> {
    checkInput(input);
    const amount = positiveUint(input.amount, "amount");
    const id = input.id === undefined ? {} : { id: uint(input.id, "id") };
    return this.#execute({ elevate: { ...id, amount, to_tier: lockTier(input.toTier) } }, options);
  }

  /** Releases expired positions of any owner. */
  async release(input: { ids: UintInput[] }, options: RequestOptions = {}): Promise<ExecuteMessage> {
    if (!Array.isArray(input?.ids) || input.ids.length < 1 || input.ids.length > MAX_RELEASE_BATCH) throw new InvalidInputError(`release takes 1 to ${MAX_RELEASE_BATCH} ids`);
    return this.#execute({ release: { ids: Array.from(input.ids, (id) => uint(id, "id")) } }, options);
  }

  /** Releases the sender's own expired positions. */
  async withdrawReleased(input: { limit?: number | undefined } = {}, options: RequestOptions = {}): Promise<ExecuteMessage> {
    checkInput(input);
    const { limit } = input;
    if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= 0xffffffff)) throw new InvalidInputError("limit must be a positive integer");
    return this.#execute({ withdraw_released: limit === undefined ? {} : { limit } }, options);
  }

  /** Claims rewards in all denoms, or in the given assets as the reads return them. */
  async claim(input: { assets?: AssetInfo[] | undefined } = {}, options: RequestOptions = {}): Promise<ExecuteMessage> {
    checkInput(input);
    const { assets } = input;
    if (assets === undefined) return this.#execute({ claim: {} }, options);
    if (!Array.isArray(assets) || assets.length === 0) throw new InvalidInputError("assets must be a non-empty list, omit it to claim everything");
    return this.#execute({ claim: { denoms: Array.from(assets, assetKey) } }, options);
  }
}
