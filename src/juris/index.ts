import type { Lcd } from "../transport/lcd.js";
import { JurisStaking } from "./staking/index.js";

export class Juris {
  readonly #lcd: Lcd;
  readonly #addresses: { staking: string; token: string };
  #staking: JurisStaking | undefined;

  constructor(lcd: Lcd, addresses: { staking: string; token: string }) {
    this.#lcd = lcd;
    this.#addresses = addresses;
  }

  get staking(): JurisStaking {
    return (this.#staking ??= new JurisStaking(this.#lcd, this.#addresses));
  }
}
