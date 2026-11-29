import { expect, test } from "vitest";
import { ConnectionError, QueryError } from "../../src/index";
import { Lcd, toBase64 } from "../../src/transport/lcd";
import { grpc, json } from "./node";

const lcd = (answer: () => Promise<Response> | Response, timeoutMs = 1000) => new Lcd("http://node", async () => answer(), timeoutMs);

test("path segments are base64url with padding", async () => {
  const text = "ÿÿÿ~~~???";
  expect(toBase64(JSON.stringify({ q: text }))).toMatch(/[+/]/);
  let url = "";
  await new Lcd("http://node", async (u) => ((url = u), json({ data: 1 })), 1000).smart("c", { q: text });
  const segment = url.split("/smart/")[1]!;
  expect(segment).toMatch(/^[A-Za-z0-9_=-]+$/);
  expect(segment.length % 4).toBe(0);
  expect(Buffer.from(segment, "base64url").toString()).toBe(JSON.stringify({ q: text }));
});

test.each([
  ["network failure", () => Promise.reject(new TypeError("failed"))],
  ["HTML page", () => json("<html>", 502)],
  ["HTTP 429", () => json({ message: "slow down" }, 429)],
  ["gRPC 12", () => grpc(12, "Not Implemented", 501)],
  ["gRPC 14", () => grpc(14, "unavailable", 503)],
  ["jsonrpc envelope", () => json({ jsonrpc: "", error: { code: -32701, message: "not implemented" } }, 501)],
  ["HTML with 200", () => json("<html>")],
  ["no data", () => json({})],
  ["JSON null", () => json("null")],
])("%s is a connection error", async (_name, answer) => {
  await expect(lcd(answer).smart("c", {})).rejects.toBeInstanceOf(ConnectionError);
});

test.each([2, 3, 5])("gRPC %i is a query error with its message", async (code) => {
  const error = await lcd(() => grpc(code, "out of gas")).smart("c", {}).catch((e) => e);
  expect(error).toBeInstanceOf(QueryError);
  expect(error).toMatchObject({ code, message: "out of gas" });
});

test.each([2, 3, 5])("gRPC %i outside a smart query is a connection error", async (code) => {
  await expect(lcd(() => grpc(code, "x")).latestBlockTime()).rejects.toBeInstanceOf(ConnectionError);
  await expect(lcd(() => grpc(code, "x")).raw("c", "k")).rejects.toBeInstanceOf(ConnectionError);
});

test("an error answer with data is still an error", async () => {
  await expect(lcd(() => json({ data: 1 }, 500)).smart("c", {})).rejects.toBeInstanceOf(ConnectionError);
});

test("inherited data is not an answer", async () => {
  (Object.prototype as any).data = { phase: "live" };
  try {
    await expect(lcd(() => json({})).smart("c", {})).rejects.toBeInstanceOf(ConnectionError);
  } finally {
    delete (Object.prototype as any).data;
  }
});

test("a message that is no string does not escape as TypeError", async () => {
  await expect(lcd(() => json({ code: 2, message: { toString: 1 } }, 500)).smart("c", {})).rejects.toBeInstanceOf(QueryError);
});

test("the timeout covers the body, and an abort after the body still rejects", async () => {
  const slow = { status: 200, ok: true, text: () => new Promise(() => {}) } as unknown as Response;
  await expect(lcd(() => slow, 10).smart("c", {})).rejects.toThrow(/no answer within/);
  const controller = new AbortController();
  const reason = new Error("gone");
  const late = { status: 200, ok: true, text: async () => (controller.abort(reason), '{"data":1}') } as unknown as Response;
  await expect(lcd(() => late).smart("c", {}, { signal: controller.signal })).rejects.toBe(reason);
});

test("an abort ends a request whose fetch ignores the signal", async () => {
  const controller = new AbortController();
  const reason = new Error("gone");
  const pending = lcd(() => new Promise<Response>(() => {})).smart("c", {}, { signal: controller.signal });
  controller.abort(reason);
  await expect(pending).rejects.toBe(reason);
});

test("a status is kept", async () => {
  expect(await lcd(() => json("{}", 429)).smart("c", {}).catch((e) => e)).toMatchObject({ status: 429 });
});

const hang = (_url: string, init: { signal: AbortSignal }) =>
  new Promise<Response>((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));

test("a timeout is a connection error", async () => {
  await expect(new Lcd("http://node", hang, 10).smart("c", {})).rejects.toThrow(/no answer within 10 ms/);
});

test("an abort rejects with the caller's reason", async () => {
  const controller = new AbortController();
  const reason = new Error("unmounted");
  const pending = new Lcd("http://node", hang, 1000).smart("c", {}, { signal: controller.signal });
  controller.abort(reason);
  await expect(pending).rejects.toBe(reason);
});

test("an aborted signal sends nothing", async () => {
  let sent = 0;
  await expect(new Lcd("http://node", async () => (sent++, json({ data: 1 })), 1000).smart("c", {}, { signal: AbortSignal.abort("stop") })).rejects.toBe("stop");
  expect(sent).toBe(0);
});

test("raw keys: value, absent and garbage", async () => {
  expect(await lcd(() => json({ data: "dHJ1ZQ==" })).raw("c", "k")).toBe("true");
  expect(await lcd(() => json({ data: null })).raw("c", "k")).toBeNull();
  expect(await lcd(() => json({ data: "" })).raw("c", "k")).toBeNull();
  await expect(lcd(() => json({ data: "%%" })).raw("c", "k")).rejects.toBeInstanceOf(ConnectionError);
});

test("block time drops fractions", async () => {
  const at = (time: unknown) => lcd(() => json({ block: { header: { time } } })).latestBlockTime();
  expect(await at("2026-11-29T00:00:01.999999999Z")).toBe(Date.parse("2026-11-29T00:00:01Z") / 1000);
  expect(await at("2026-11-29T00:00:01Z")).toBe(Date.parse("2026-11-29T00:00:01Z") / 1000);
  for (const bad of ["2026-13-45T99:99:99Z", "0001-01-01T00:00:00Z", undefined]) await expect(at(bad)).rejects.toBeInstanceOf(ConnectionError);
  await expect(at("soon")).rejects.toBeInstanceOf(ConnectionError);
});
