import { type ContractError, statusOf } from "../shared/contract/api";

const NOT_FOUND = 404;
const METHOD_NOT_ALLOWED = 405;
const UNSUPPORTED_TYPE = 415;
const INTERNAL = 500;

/** Answers that come from the server itself, not from the contract with the phone. */
export const SERVER_ERROR_STATUS = {
  NOT_FOUND,
  METHOD_NOT_ALLOWED,
  UNSUPPORTED_TYPE,
  INTERNAL,
} as const;

export type ServerOnlyError = keyof typeof SERVER_ERROR_STATUS;
export type ErrorCode = ContractError | ServerOnlyError;

/** One status for every code, so a code in a log always means the same thing to the phone. */
export function httpStatus(code: ErrorCode): number {
  return code in SERVER_ERROR_STATUS
    ? SERVER_ERROR_STATUS[code as ServerOnlyError]
    : statusOf(code as ContractError);
}

/** What the phone gets for an error. The request number links it to the server's log. */
export function errorBody(
  code: ErrorCode,
  requestId: string,
): { error: ErrorCode; requestId: string } {
  return { error: code, requestId };
}
