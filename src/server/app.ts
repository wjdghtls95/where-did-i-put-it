import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { sharedConfig } from "../shared/config";
import { validateId } from "../shared/contract/validate";
import { authenticate } from "./auth";
import { readBody } from "./body";
import type { ServerConfig } from "./config";
import type { Db } from "./db";
import type { ErrorCode } from "./errors";
import {
  type Ctx,
  type Handled,
  isFailure,
  pairHandler,
  ping,
  putPhotoHandler,
  putPlaceHandler,
  putRecordHandler,
  type Trace,
} from "./handlers";
import { createKeyedLock } from "./lock";
import { type Logger, STAGES, type Stage } from "./logger";
import { createFailureThrottle } from "./pairing";
import type { PhotoFiles } from "./photoFiles";
import {
  applyCors,
  errorReply,
  isClosing,
  type Reply,
  sendPreflight,
  sendReply,
} from "./respond";
import { matchRoute } from "./router";

const { headers: names, maxPhotoBytes } = sharedConfig.sync;
const OPTIONS = "OPTIONS";

export type AppDeps = {
  config: ServerConfig;
  db: Db;
  photos: PhotoFiles;
  log: Logger;
  now: () => number;
  newRequestId: () => string;
  randomBytes: (n: number) => Uint8Array;
};

/** How many times a header was sent. `rawHeaders` is [name, value, name, value, ...]. */
function countHeader(rawHeaders: string[], name: string): number {
  return rawHeaders.filter(
    (entry, i) => i % 2 === 0 && entry.toLowerCase() === name,
  ).length;
}

const asString = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value.join(", ") : value;

/**
 * One request from start to finish. The order is on purpose:
 * who are you (auth) -> is there such a route -> is the id allowed -> read the body -> do it.
 * A refusal before the body is read still reads (and drops) the body first, because a browser that
 * is still sending cannot show the answer; it only says "Load failed".
 */
async function handle(
  ctx: Ctx,
  newRequestId: () => string,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const { config, log } = ctx;
  // Reading on after a refusal also lets Node see what was sent behind it: drop that unanswered.
  if (isClosing(req.socket)) {
    req.resume();
    return;
  }
  const requestId = newRequestId();
  const started = ctx.now();
  const trace: Trace = { stage: STAGES.route };
  res.setHeader(names.requestId, requestId);
  applyCors(req, res, config.allowedOrigin);

  const done = (
    reply: Reply,
    extra: { code?: ErrorCode; drop?: boolean } = {},
  ) => {
    sendReply(res, reply, extra.drop ? config.lingerMs : undefined);
    log.info("request-done", {
      requestId,
      status: reply.status,
      ms: ctx.now() - started,
      ...(extra.code === undefined
        ? {}
        : { code: extra.code, stage: trace.stage }),
    });
  };
  /** Refuses without having read the body: read it (bounded) first so the answer can be seen. */
  const refuse = async (code: ErrorCode, headers?: Record<string, string>) => {
    const rest = await readBody(req, 0, config.drainLimitBytes);
    if (!rest.ok && rest.reason === "ABORTED") {
      log.info("client-aborted", { requestId, stage: trace.stage });
      return;
    }
    done(errorReply(code, requestId, headers), {
      code,
      drop: !rest.ok && rest.dropConnection,
    });
  };

  try {
    if (req.method === OPTIONS) {
      sendPreflight(req, res, config.allowedOrigin);
      return;
    }

    trace.stage = STAGES.route;
    const route = matchRoute(req.method ?? "", req.url ?? "");
    // Pairing is the one route that needs no token: the one-time code in its body is the proof.
    const isPairing = route.kind === "match" && route.route === "pair";

    if (!isPairing) {
      trace.stage = STAGES.auth;
      // Node keeps only the first of two Authorization headers, while other software may keep the
      // last, so a request with two could mean different things to different programs: refuse it.
      const doubled = countHeader(req.rawHeaders, "authorization") > 1;
      const who = authenticate(ctx.db, asString(req.headers.authorization));
      if (doubled || !who.ok) {
        await refuse("UNAUTHORIZED", { "www-authenticate": "Bearer" });
        return;
      }
      trace.stage = STAGES.route;
    }
    if (route.kind === "not-found") {
      await refuse("NOT_FOUND");
      return;
    }
    if (route.kind === "method") {
      await refuse("METHOD_NOT_ALLOWED", { allow: route.allow.join(", ") });
      return;
    }
    if (route.route === "ping") {
      done(ping(ctx));
      return;
    }

    trace.stage = STAGES.validate;
    const id = route.id ?? "";
    if (route.route !== "pair") {
      const idCheck = validateId(id);
      if (!idCheck.ok) {
        await refuse(idCheck.error);
        return;
      }
    }

    trace.stage = STAGES.body;
    const limit = route.route === "photo" ? maxPhotoBytes : config.maxJsonBytes;
    const body = await readBody(req, limit, config.drainLimitBytes);
    if (!body.ok) {
      if (body.reason === "ABORTED") {
        log.info("client-aborted", { requestId, stage: STAGES.body });
        return;
      }
      done(errorReply("TOO_BIG", requestId), {
        code: "TOO_BIG",
        drop: body.dropConnection,
      });
      return;
    }

    const headers = req.headers as Record<string, string | undefined>;
    const handled: Handled =
      route.route === "pair"
        ? pairHandler(ctx, trace, requestId, headers, body.bytes)
        : route.route === "photo"
          ? await putPhotoHandler(ctx, trace, id, headers, body.bytes)
          : route.route === "place"
            ? putPlaceHandler(ctx, trace, id, requestId, headers, body.bytes)
            : putRecordHandler(ctx, trace, id, requestId, headers, body.bytes);
    if (isFailure(handled)) {
      trace.stage = handled.stage;
      done(errorReply(handled.fail, requestId), { code: handled.fail });
      return;
    }
    done(handled);
  } catch (error) {
    // Anything unexpected: the phone gets only the request number, the log gets the cause.
    const stage: Stage = trace.stage;
    log.error("request-failed", {
      requestId,
      stage,
      cause:
        error instanceof Error
          ? `${error.name}: ${error.message}`
          : String(error),
    });
    if (res.headersSent) {
      res.socket?.destroy();
      return;
    }
    sendReply(res, errorReply("INTERNAL", requestId), config.lingerMs);
  }
}

/** The whole server: listens when the caller says so. Nothing here reads the environment. */
export function createAppServer(deps: AppDeps): Server {
  const { config } = deps;
  const ctx: Ctx = {
    config,
    db: deps.db,
    photos: deps.photos,
    log: deps.log,
    now: deps.now,
    lock: createKeyedLock(),
    randomBytes: deps.randomBytes,
    pairThrottle: createFailureThrottle({
      limit: config.pairing.failLimit,
      windowMs: config.pairing.failWindowMs,
      now: deps.now,
    }),
  };
  return createServer(
    {
      requestTimeout: config.requestTimeoutMs,
      headersTimeout: config.headersTimeoutMs,
      connectionsCheckingInterval: config.timeoutCheckIntervalMs,
    },
    (req, res) => {
      handle(ctx, deps.newRequestId, req, res).catch((error: unknown) => {
        // `handle` catches its own errors; this is the last net so a bug cannot crash the process.
        deps.log.error("request-failed", {
          stage: STAGES.route,
          cause: error instanceof Error ? error.message : String(error),
        });
        res.socket?.destroy();
      });
    },
  );
}
