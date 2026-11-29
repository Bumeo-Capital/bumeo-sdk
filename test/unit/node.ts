import { readFileSync } from "node:fs";
import { createBumeoClient, type BumeoClientOptions } from "../../src/index";

export const STAKING = `terra1${"s".repeat(38)}`;
export const TOKEN = `terra1${"t".repeat(38)}`;
export const CW2 = JSON.stringify({ contract: "crates.io:juris-staking", version: "0.0.1" });
export const NOW = Date.parse("2026-12-01T00:00:00Z") / 1000;

export const fixture = (name: string): string => readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), "utf8");
export const json = (body: unknown, status = 200): Response => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
export const grpc = (code: number, message: string, status = 500): Response => json({ code, message, details: [] }, status);
export const legacy = (): Response => json(fixture("legacy-migration-status"), 500);
export const live = { phase: "live" };

const MAINNET_STAKING = "terra1rta0rnaxz9ww6hnrj9347vdn66gkgxcmcwgpm2jj6qulv8adc52s95qa5y";
type Answer = unknown | Response | ((arg: any) => unknown);
const decode = (segment: string): string => Buffer.from(segment, "base64url").toString();

/** A fake LCD node. `smart` is keyed by query name, `raw` by storage key. */
export function node(answers: { smart?: Record<string, Answer>; raw?: Record<string, Answer>; blockTime?: string } = {}) {
  const rawAnswers: Record<string, Answer> = { contract_info: CW2, ...answers.raw };
  const calls: { url: string; kind: string; name: string; contract: string; msg?: any }[] = [];
  const fetch = async (url: string, init: { signal: AbortSignal; cache: string }): Promise<Response> => {
    if (init.cache !== "no-store") throw new Error("cached request");
    init.signal.throwIfAborted();
    if (url.endsWith("/blocks/latest")) {
      calls.push({ url, kind: "block", name: "latest", contract: "" });
      return json({ block: { header: { time: answers.blockTime ?? "2026-12-01T00:00:00.123456789Z" } } });
    }
    const [, contract, kind, segment] = /contract\/([^/]+)\/(smart|raw)\/(.+)$/.exec(url)! as unknown as [string, string, string, string];
    const text = decode(segment);
    const msg = kind === "smart" ? JSON.parse(text) : undefined;
    const name = msg ? Object.keys(msg)[0]! : text;
    calls.push({ url, kind, name, contract, msg });
    let answer = (contract === STAKING || contract === MAINNET_STAKING ? (kind === "smart" ? answers.smart : rawAnswers) : undefined)?.[name];
    if (typeof answer === "function") answer = (answer as any)(msg?.[name]);
    answer = await answer;
    if (answer instanceof Response) return answer;
    if (kind === "raw") return json({ data: answer === undefined || answer === null ? null : Buffer.from(String(answer)).toString("base64") });
    return json({ data: answer });
  };
  return { fetch, calls, count: (name: string) => calls.filter((c) => c.name === name).length };
}

export function client(fetch: BumeoClientOptions["fetch"], extra: BumeoClientOptions = {}) {
  return createBumeoClient({ chainId: "test", lcd: "http://node", juris: { staking: STAKING, token: TOKEN }, fetch, ...extra });
}

export const position = (id: number | bigint, owner = "terra1a", release = NOW + 100, amount = "5") => ({ id: String(id), owner, amount, tier: "gold", release });
