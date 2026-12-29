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

const closing = new WeakSet<object>();

/** True once we have said "connection: close" on it: nothing that still arrives there is carried out. */
export function isClosing(socket: object): boolean {
  return closing.has(socket);
}

/**
 * Closes the connection in stages (RFC 9112, 9.6): first only our side, then, for a while, what the
 * other side still sends is read and thrown away, then all of it. Closing at once with unread bytes
 * waiting sends a reset, which can erase the answer before the other side has read it.
 */
function closeInStages(res: ServerResponse, lingerMs: number): void {
  const socket = res.socket;
  if (!socket) {
    return;
  }
  closing.add(socket);
  // Node closes such a connection by calling this as soon as the answer is written, so it is
  // replaced for this one connection.
  socket.destroySoon = () => {
    if (socket.writableEnded) {
      return;
    }
    socket.end();
    const timer = setTimeout(() => socket.destroy(), lingerMs);
    socket.once("close", () => clearTimeout(timer));
  };
  res.req.resume();
}

/** `lingerMs` is given when the rest of the request is not worth reading: answer, then close. */
export function sendReply(
  res: ServerResponse,
  reply: Reply,
  lingerMs?: number,
): void {
  res.statusCode = reply.status;
  res.setHeader("content-type", JSON_TYPE);
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  for (const [name, value] of Object.entries(reply.headers ?? {})) {
    res.setHeader(name, value);
  }
  if (lingerMs !== undefined) {
    res.setHeader("connection", "close");
    closeInStages(res, lingerMs);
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
