import type { IncomingMessage, ServerResponse } from "node:http";
import { sharedConfig } from "../shared/config";
import { type ErrorCode, errorBody, httpStatus } from "./errors";

const { headers: names } = sharedConfig.sync;

const JSON_TYPE = "application/json; charset=utf-8";
const NO_CONTENT = 204;
/** How long a browser may remember a permission check, in seconds. */
const PREFLIGHT_MAX_AGE = "600";
const ALLOWED_METHODS = "GET, POST, PUT, OPTIONS";
const ALLOWED_HEADERS = [
  "authorization",
  names.contentType,
  names.sha256,
  names.width,
  names.height,
  names.createdAt,
].join(", ");

export type Reply = {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
};

/** Marks a response as coming from the allowed web address only; anything else gets nothing. */
export function applyCors(
  req: IncomingMessage,
  res: ServerResponse,
  allowedOrigin: string,
): void {
  res.setHeader("vary", "Origin");
  if (req.headers.origin === allowedOrigin) {
    res.setHeader("access-control-allow-origin", allowedOrigin);
    res.setHeader("access-control-expose-headers", names.requestId);
  }
}

/** Answers the browser's "may I?" check. It needs no token, and grants nothing to other origins. */
export function sendPreflight(
  req: IncomingMessage,
  res: ServerResponse,
  allowedOrigin: string,
): void {
  if (req.headers.origin === allowedOrigin) {
    res.setHeader("access-control-allow-methods", ALLOWED_METHODS);
    res.setHeader("access-control-allow-headers", ALLOWED_HEADERS);
    res.setHeader("access-control-max-age", PREFLIGHT_MAX_AGE);
  }
  res.statusCode = NO_CONTENT;
  res.end();
}

export function sendReply(
  res: ServerResponse,
  reply: Reply,
  dropConnection = false,
): void {
  res.statusCode = reply.status;
  res.setHeader("content-type", JSON_TYPE);
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  for (const [name, value] of Object.entries(reply.headers ?? {})) {
    res.setHeader(name, value);
  }
  if (dropConnection) {
    // The rest of the request is not worth reading: answer, then close.
    res.setHeader("connection", "close");
    res.once("finish", () => res.socket?.destroySoon());
  }
  res.end(JSON.stringify(reply.body));
}

export function errorReply(
  code: ErrorCode,
  requestId: string,
  headers?: Record<string, string>,
): Reply {
  const reply: Reply = {
    status: httpStatus(code),
    body: errorBody(code, requestId),
  };
  if (headers !== undefined) {
    reply.headers = headers;
  }
  return reply;
}
