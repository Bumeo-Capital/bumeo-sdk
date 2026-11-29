import type { StakingState } from "./juris/staking/types.js";

/** Base class of every error the SDK throws itself. */
export class BumeoError extends Error {
  // Literal names survive minification.
  override name: string = "BumeoError";
  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
    if (options && "cause" in options) (this as { cause?: unknown }).cause = options.cause;
  }
}

/** The client configuration is incomplete. */
export class ConfigurationError extends BumeoError {
  override name = "ConfigurationError";
}

/** A value passed to the SDK is invalid. No request was sent. */
export class InvalidInputError extends BumeoError {
  override name = "InvalidInputError";
}

/** The node could not be reached or did not answer the query. */
export class ConnectionError extends BumeoError {
  override name = "ConnectionError";
  readonly status: number | undefined;
  constructor(message: string, options: { status?: number; cause?: unknown } = {}) {
    super(message, options);
    this.status = options.status;
  }
}

/** The contract rejected the query, or answered in a shape that is not staking-v2. */
export class QueryError extends BumeoError {
  override name = "QueryError";
  readonly code: number | undefined;
  constructor(message: string, code?: number) {
    super(message);
    this.code = code;
  }
}

/** The staking contract is not Live, so the SDK returns no message. */
export class NotLiveError extends BumeoError {
  override name = "NotLiveError";
  readonly state: StakingState;
  constructor(state: StakingState) {
    super(`staking is not live (state: ${state})`);
    this.state = state;
  }
}
