import { InvalidInputError } from "../../errors.js";

const U128_MAX = (1n << 128n) - 1n;

/** A u128 as the SDK accepts it. A JavaScript number is rejected, because it loses precision above 2^53. */
export type UintInput = string | bigint;

/** Returns the canonical decimal string of a u128. */
export function uint(value: UintInput, name: string): string {
  if (typeof value !== "bigint" && !(typeof value === "string" && /^\d+$/.test(value)))
    throw new InvalidInputError(`${name} must be a decimal string or a bigint`);
  const n = BigInt(value);
  if (n < 0n || n > U128_MAX) throw new InvalidInputError(`${name} is outside the u128 range`);
  return n.toString();
}

export function positiveUint(value: UintInput, name: string): string {
  const text = uint(value, name);
  if (text === "0") throw new InvalidInputError(`${name} must be above zero`);
  return text;
}
