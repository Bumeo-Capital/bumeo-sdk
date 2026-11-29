import type { Lcd, RequestOptions } from "../../transport/lcd.js";
import { Messages } from "./messages.js";
import { Reads } from "./reads.js";
import { readState } from "./state.js";
import type { StakingState } from "./types.js";

/** Juris staking on staking-v2. */
export class JurisStaking extends Reads {
  /** Messages for the app's own wallet code. Each is returned only while the contract is Live. */
  readonly messages: Messages;
  readonly #state: (options?: RequestOptions) => Promise<StakingState>;

  constructor(lcd: Lcd, addresses: { staking: string; token: string }) {
    super(lcd, addresses.staking);
    this.messages = new Messages(lcd, addresses.staking, addresses.token);
    this.#state = (options) => readState(lcd, addresses.staking, options);
  }

  /** The contract state. A node that cannot be reached is an error and never a state. */
  state(options: RequestOptions = {}): Promise<StakingState> {
    return this.#state(options);
  }
}
