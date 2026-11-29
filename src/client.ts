import { ConfigurationError } from "./errors.js";
import { Juris } from "./juris/index.js";
import { NETWORKS } from "./networks.js";
import { Lcd, type Fetch } from "./transport/lcd.js";

export interface BumeoClientOptions {
  /** Defaults to columbus-5, the only built-in network. */
  chainId?: string | undefined;
  /** LCD endpoint. */
  lcd?: string | undefined;
  juris?: { staking?: string | undefined; token?: string | undefined } | undefined;
  /** Replaces the global fetch. */
  fetch?: Fetch | undefined;
  /** Timeout of one request in milliseconds, 1 to 2147483647. Defaults to 15 seconds. */
  timeoutMs?: number | undefined;
}

/** Access to the Bumeo products. Products are created on first access and reused. */
export class BumeoClient {
  readonly chainId: string;
  readonly #lcd: Lcd;
  readonly #addresses: { staking: string; token: string };
  #juris: Juris | undefined;

  constructor(options: BumeoClientOptions = {}) {
    this.chainId = options.chainId ?? "columbus-5";
    const network = Object.prototype.hasOwnProperty.call(NETWORKS, this.chainId) ? NETWORKS[this.chainId] : undefined;
    const lcd = options.lcd ?? network?.lcd;
    const staking = options.juris?.staking ?? network?.juris.staking;
    const token = options.juris?.token ?? network?.juris.token;
    const missing = Object.entries({ lcd, "juris.staking": staking, "juris.token": token }).filter(([, v]) => !v).map(([k]) => k);
    if (!lcd || !staking || !token) throw new ConfigurationError(`missing configuration for ${this.chainId}: ${missing.join(", ")}`);
    for (const [name, address] of [["juris.staking", staking], ["juris.token", token]] as const)
      if (!/^[a-z]{1,20}1[02-9ac-hj-np-z]{38,90}$/.test(address)) throw new ConfigurationError(`${name} is not a contract address: ${address}`);
    const timeoutMs = options.timeoutMs ?? 15_000;
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 0x7fffffff) throw new ConfigurationError("timeoutMs must be an integer from 1 to 2147483647");
    this.#lcd = new Lcd(lcd, options.fetch, timeoutMs);
    this.#addresses = { staking, token };
  }

  get juris(): Juris {
    return (this.#juris ??= new Juris(this.#lcd, this.#addresses));
  }
}

export function createBumeoClient(options: BumeoClientOptions = {}): BumeoClient {
  return new BumeoClient(options);
}
