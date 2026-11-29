import { ConnectionError, QueryError } from "../errors.js";

export interface RequestOptions {
  signal?: AbortSignal | undefined;
}

export type Fetch = (url: string, init: { signal: AbortSignal; cache: "no-store" }) => Promise<Response>;

/** gRPC codes a contract query answers with: unknown, invalid argument, not found. */
const QUERY_CODES = new Set([2, 3, 5]);

/** Standard base64 of a UTF-8 string, without Node's `Buffer`. */
export function toBase64(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** LCD nodes answer 501 to a `/` in the path, even percent-encoded, so path segments use base64url. */
function toPathSegment(text: string): string {
  return toBase64(text).replace(/\+/g, "-").replace(/\//g, "_");
}

function fromBase64(data: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
}

export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw signal.reason;
}

function own(body: object, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(body, key) ? (body as Record<string, unknown>)[key] : undefined;
}

export class Lcd {
  readonly #base: string;
  readonly #fetch: Fetch;
  readonly #timeoutMs: number;

  constructor(base: string, fetchImpl: Fetch | undefined, timeoutMs: number) {
    this.#base = base.replace(/\/+$/, "");
    this.#fetch = fetchImpl ?? ((url, init) => globalThis.fetch(url, init));
    this.#timeoutMs = timeoutMs;
  }

  /** Runs a smart query and returns its answer. */
  async smart(contract: string, msg: object, options: RequestOptions = {}): Promise<unknown> {
    const body = await this.#get(`/cosmwasm/wasm/v1/contract/${contract}/smart/${toPathSegment(JSON.stringify(msg))}`, options, true);
    const data = own(body, "data");
    if (data === undefined) throw new ConnectionError("the node answered without data");
    return data;
  }

  /** Reads a raw storage key as text, or null when it is absent. */
  async raw(contract: string, key: string, options: RequestOptions = {}): Promise<string | null> {
    const data = own(await this.#get(`/cosmwasm/wasm/v1/contract/${contract}/raw/${toPathSegment(key)}`, options, false), "data");
    if (data === null || data === "") return null;
    if (typeof data !== "string") throw new ConnectionError("the node answered with invalid raw data");
    try {
      return fromBase64(data);
    } catch (cause) {
      throw new ConnectionError("the node answered with invalid raw data", { cause });
    }
  }

  /** Time of the latest block in whole seconds, as the contract sees it. */
  async latestBlockTime(options: RequestOptions = {}): Promise<number> {
    const body = await this.#get("/cosmos/base/tendermint/v1beta1/blocks/latest", options, false);
    const time = (body as { block?: { header?: { time?: unknown } | null } | null }).block?.header?.time;
    // Nanosecond fractions are not portable in Date.parse, and the contract drops them too.
    const match = typeof time === "string" ? /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d+)?Z$/.exec(time) : null;
    const seconds = match ? Date.parse(`${match[1]}Z`) / 1000 : NaN;
    if (!(seconds > 0)) throw new ConnectionError("the node answered without a block time");
    return seconds;
  }

  async #get(path: string, { signal }: RequestOptions, isQuery: boolean): Promise<object> {
    throwIfAborted(signal);
    const controller = new AbortController();
    let stop!: (reason: unknown) => void;
    const stopped = new Promise<never>((_, reject) => (stop = reject));
    stopped.catch(() => {});
    const end = (reason: unknown) => {
      stop(reason);
      controller.abort(reason);
    };
    const onAbort = () => end(signal?.reason);
    signal?.addEventListener("abort", onAbort);
    const timer = setTimeout(() => end(new Error(`no answer within ${this.#timeoutMs} ms`)), this.#timeoutMs);
    // Called without a receiver: the native fetch of a browser rejects any other than the window.
    const call = this.#fetch;
    let response: Response;
    let text: string;
    try {
      // The race ends the request even when a replaced fetch ignores the signal.
      response = await Promise.race([call(this.#base + path, { signal: controller.signal, cache: "no-store" }), stopped]);
      text = await Promise.race([response.text(), stopped]);
    } catch (cause) {
      throwIfAborted(signal);
      throw new ConnectionError(`request failed: ${cause instanceof Error ? cause.message : "unknown error"}`, { cause });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
    throwIfAborted(signal);
    const { status, ok } = response;
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch (cause) {
      throw new ConnectionError(`the node answered HTTP ${status} without JSON`, { status, cause });
    }
    if (typeof body !== "object" || body === null) throw new ConnectionError(`the node answered HTTP ${status} without an object`, { status });
    if (ok) return body;
    const code = own(body, "code");
    const message = own(body, "message");
    const detail = typeof message === "string" ? message : "";
    if (isQuery && typeof code === "number" && QUERY_CODES.has(code)) throw new QueryError(detail, code);
    throw new ConnectionError(`the node answered HTTP ${status}${detail && `: ${detail}`}`, { status });
  }
}
