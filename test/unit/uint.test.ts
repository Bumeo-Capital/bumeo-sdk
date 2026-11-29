import { expect, test } from "vitest";
import { InvalidInputError } from "../../src/index";
import { positiveUint, uint } from "../../src/juris/staking/uint";

const MAX = (1n << 128n) - 1n;

test("strings and bigints give the same text", () => {
  for (const v of [0n, 9007199254740993n, MAX]) {
    expect(uint(v, "x")).toBe(v.toString());
    expect(uint(v.toString(), "x")).toBe(v.toString());
  }
  expect(uint("007", "x")).toBe("7");
});

test.each([5, -1n, "-1", "1.5", "", " 1", "0x10", "1e3", MAX + 1n, (MAX + 1n).toString(), null, undefined, true])("%s is rejected", (v) => {
  expect(() => uint(v as any, "x")).toThrow(InvalidInputError);
});

test("zero is not positive", () => expect(() => positiveUint("0", "x")).toThrow(InvalidInputError));
