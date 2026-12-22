// THROW-AWAY EXPERIMENT (spike branch, never merged). See Obsidian: 자료 12.
// Question: can a page on one https address upload a file to a server on another https
// address of the same Tailscale network? This server has two listeners on purpose, so the
// page and the API are different origins and the browser's CORS check is really exercised.
//
//   ALLOWED_ORIGIN=https://NAME.TAILNET.ts.net:9443 node spike/tailnet-upload/server.mjs
//
// Both listeners are bound to 127.0.0.1; `tailscale serve` is what makes them reachable.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const API_PORT = Number(process.env.API_PORT ?? 8451);
const PAGE_PORT = Number(process.env.PAGE_PORT ?? 8452);
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN;
const MAX_BYTES = 5 * 1024 * 1024;
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

if (!ALLOWED_ORIGIN) {
  console.error(
    "Set ALLOWED_ORIGIN to the address of the page, e.g. https://NAME.TAILNET.ts.net:9443",
  );
  process.exit(1);
}

const token = process.env.SPIKE_TOKEN ?? randomBytes(18).toString("base64url");
const dir = join(tmpdir(), "spike-upload");
mkdirSync(dir, { recursive: true });
const pageHtml = readFileSync(new URL("./page/index.html", import.meta.url));

function tokenOk(header) {
  const expected = Buffer.from(`Bearer ${token}`);
  const given = Buffer.from(header ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function send(res, status, body, extra = {}) {
  res.writeHead(status, { "content-type": "application/json", ...extra });
  res.end(JSON.stringify(body));
}

// Finding from the first phone test: when the server answers (for example 401) before the
// request body has been received, Safari reports a bare "Load failed" instead of the status.
// So a refusal waits until the body has been read (and thrown away), then answers.
function answerAfterBody(req, res, status, body, extra = {}) {
  let thrownAway = 0;
  const answer = () => send(res, status, body, extra);
  if (req.complete) {
    answer();
    return;
  }
  req.on("data", (chunk) => {
    thrownAway += chunk.length;
    if (thrownAway > MAX_BYTES * 2) {
      req.destroy();
    }
  });
  req.on("end", answer);
  req.resume();
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (tooBig) {
        return; // keep reading and throwing away, so the client can still get our 413 answer
      }
      if (size > MAX_BYTES) {
        tooBig = true;
        chunks.length = 0;
        reject(Object.assign(new Error("too big"), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

createServer(async (req, res) => {
  const origin = req.headers.origin;
  const cors =
    origin === ALLOWED_ORIGIN
      ? {
          "access-control-allow-origin": origin,
          "access-control-allow-methods": "GET, PUT, OPTIONS",
          "access-control-allow-headers": "authorization, content-type",
          "access-control-max-age": "600",
          vary: "Origin",
        }
      : { vary: "Origin" };
  const url = new URL(req.url ?? "/", "http://local");
  console.log(`${req.method} ${url.pathname} origin=${origin ?? "-"}`);

  if (req.method === "OPTIONS") {
    res.writeHead(origin === ALLOWED_ORIGIN ? 204 : 403, cors);
    res.end();
    return;
  }
  if (!tokenOk(req.headers.authorization)) {
    answerAfterBody(req, res, 401, { error: "unauthorized" }, cors);
    return;
  }
  if (req.method === "GET" && url.pathname === "/ping") {
    send(res, 200, { ok: true, now: Date.now() }, cors);
    return;
  }
  const match = url.pathname.match(/^\/photo\/([^/]+)$/);
  if (req.method === "PUT" && match) {
    const id = match[1];
    if (!ID_PATTERN.test(id)) {
      answerAfterBody(req, res, 400, { error: "bad id" }, cors);
      return;
    }
    try {
      const body = await readBody(req);
      const file = join(dir, `${id}.bin`);
      if (existsSync(file)) {
        send(res, 200, { id, bytes: body.length, status: "already-had" }, cors);
        return;
      }
      writeFileSync(file, body);
      send(
        res,
        201,
        { id, bytes: body.length, status: "stored", receivedAt: Date.now() },
        cors,
      );
    } catch (err) {
      send(res, err.status ?? 500, { error: String(err.message) }, cors);
    }
    return;
  }
  answerAfterBody(req, res, 404, { error: "not found" }, cors);
}).listen(API_PORT, "127.0.0.1");

createServer((req, res) => {
  if (req.url === "/" || req.url === "/index.html") {
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(pageHtml);
    return;
  }
  res.writeHead(404);
  res.end();
}).listen(PAGE_PORT, "127.0.0.1");

console.log(`page  http://127.0.0.1:${PAGE_PORT}   (made reachable by tailscale serve)`);
console.log(`api   http://127.0.0.1:${API_PORT}`);
console.log(`allowed page origin: ${ALLOWED_ORIGIN}`);
console.log(`token (type it into the page): ${token}`);
