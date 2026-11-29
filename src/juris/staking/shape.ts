// Checks of contract answers. Legacy code answers some queries of the same name in another shape.
import { QueryError } from "../../errors.js";
import type { AssetInfo, Tier } from "./generated.js";
import type { PerClass, PerTier } from "./types.js";

/** An unchecked answer. Its field names come from the generated type, so a renamed field fails the type check. */
export type Raw<T> = { readonly [K in keyof Required<T>]: unknown };

function fail(what: string): never {
  throw new QueryError(`unexpected answer from the staking contract: ${what}`);
}

export function obj<T>(value: unknown, what: string): Raw<T> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(what);
  return value as Raw<T>;
}

export function list(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) fail(what);
  return value;
}

export function str(value: unknown, what: string): string {
  if (typeof value !== "string" || value === "") fail(what);
  return value;
}

export function uintStr(value: unknown, what: string): string {
  if (typeof value !== "string" || !/^\d+$/.test(value)) fail(what);
  return value;
}

export function int(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) fail(what);
  return value;
}

export function perClass<T>(value: unknown, what: string, read: (v: unknown, what: string) => T): PerClass<T> {
  const v = list(value, what);
  if (v.length !== 5) fail(what);
  const at = (i: number) => read(v[i], what);
  return { bonded: at(0), unbonding: at(1), bronze: at(2), silver: at(3), gold: at(4) };
}

export function perTier<T>(value: unknown, what: string, read: (v: unknown, what: string) => T): PerTier<T> {
  const v = list(value, what);
  if (v.length !== 4) fail(what);
  const at = (i: number) => read(v[i], what);
  return { unbonding: at(0), bronze: at(1), silver: at(2), gold: at(3) };
}

export function tier(value: unknown, what: string): Tier {
  if (value !== "unbonding" && value !== "bronze" && value !== "silver" && value !== "gold") fail(what);
  return value;
}

export function asset(value: unknown, what: string): AssetInfo {
  const a = obj<{ native_token: unknown; token: unknown }>(value, what);
  if (a.native_token !== undefined) return { native_token: { denom: str(obj<{ denom: string }>(a.native_token, what).denom, what) } };
  if (a.token !== undefined) return { token: { contract_addr: str(obj<{ contract_addr: string }>(a.token, what).contract_addr, what) } };
  return fail(what);
}
