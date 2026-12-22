import { connect } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { createPairingCode } from "../../src/server/pairing";
import { sharedConfig } from "../../src/shared/config";
import { json, ORIGIN, startTestServer, type TestServer } from "./helpers";

const { sync } = sharedConfig;
const TTL = 600_000;
const open: TestServer[] = [];
const start = async (overrides: Parameters<typeof startTestServer>[0] = {}) => {
  const s = await startTestServer(overrides);
  open.push(s);
  return s;
};
afterEach(async () => {
  while (open.length > 0) {
    await open.pop()?.close();
  }
});

let seed = 100;
const nextSeed = () => {
  seed = (seed % 200) + 1;
  return seed;
};
const newCode = (s: TestServer) =>
  createPairingCode(s.db, {
    randomBytes: (n) => new Uint8Array(n).fill(nextSeed()),
    now: s.now,
    ttlMs: TTL,
  }).code;

const pair = (
  s: TestServer,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  fetch(`${s.url}/pair`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : json(body),
  });

describe("POST /pair", () => {
  test("a good code gives a token that works at once, and needs no token itself", async () => {
    const s = await start();
    const code = newCode(s);
    const res = await pair(s, { code, name: "내 아이폰" });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      token: string;
      deviceId: string;
      apiVersion: number;
    };
    expect(body.token).toMatch(/^[0-9a-f]{64}$/);
    expect(body.apiVersion).toBe(sync.apiVersion);
    const ping = await fetch(`${s.url}/ping`, {
      headers: { authorization: `Bearer ${body.token}` },
    });
    expect(ping.status).toBe(200);
    expect(
      s.db.get("select name from devices where id = ?", [body.deviceId])?.name,
    ).toBe("내 아이폰");
  });

  test("the same code a second time is refused", async () => {
    const s = await start();
    const code = newCode(s);
    expect((await pair(s, { code })).status).toBe(201);
    const second = await pair(s, { code });
    expect(second.status).toBe(401);
    expect(await second.json()).toMatchObject({ error: "INVALID_CODE" });
  });

  test("a code that has expired is refused", async () => {
    const s = await start();
    const code = newCode(s);
    s.advance(TTL + 1);
    expect((await pair(s, { code })).status).toBe(401);
  });

  test("ten phones using one code at once: exactly one gets in", async () => {
    const s = await start();
    const code = newCode(s);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => pair(s, { code })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(s.db.get("select count(*) as n from devices", [])?.n).toBe(2);
  });

  test("wrong shapes get the contract's codes: bad JSON, wrong type, bad code, bad name", async () => {
    const s = await start();
    const bad: [unknown, number, string][] = [
      ["{", 400, "INVALID_BODY"],
      ["null", 400, "INVALID_BODY"],
      [{ code: 5 }, 400, "INVALID_BODY"],
      [{ code: "x" }, 401, "INVALID_CODE"],
      [{ code: "0".repeat(32), name: "   " }, 400, "NAME_EMPTY"],
    ];
    for (const [body, status, code] of bad) {
      const res = await pair(s, body);
      expect(res.status, JSON.stringify(body)).toBe(status);
      expect(await res.json()).toMatchObject({ error: code });
    }
  });

  test("the body must be JSON", async () => {
    const s = await start();
    const res = await pair(s, "code=abc", { "content-type": "text/plain" });
    expect(res.status).toBe(415);
  });

  test("a huge body is refused as too big and nothing is created", async () => {
    const s = await start();
    const res = await pair(s, { code: "a".repeat(s.config.maxJsonBytes) });
    expect(res.status).toBe(413);
    expect(s.db.get("select count(*) as n from devices", [])?.n).toBe(1);
  });

  test("a text that tries to break the database is just a wrong code", async () => {
    const s = await start();
    const res = await pair(s, { code: "' or 1=1; --" });
    expect(res.status).toBe(401);
    expect(s.db.get("select count(*) as n from devices", [])?.n).toBe(1);
  });

  test("a wrong code is refused with the same answer as a used one, so guessing learns nothing", async () => {
    const s = await start();
    const code = newCode(s);
    await pair(s, { code });
    const used = await (await pair(s, { code })).json();
    const unknown = await (await pair(s, { code: "0".repeat(32) })).json();
    expect(Object.keys(used as object).sort()).toEqual(
      Object.keys(unknown as object).sort(),
    );
    expect((used as { error: string }).error).toBe(
      (unknown as { error: string }).error,
    );
  });
});

describe("guessing codes", () => {
  test("after too many wrong codes, even the right one is refused for a while, then works again", async () => {
    const s = await start();
    const code = newCode(s);
    const { failLimit, failWindowMs } = s.config.pairing;
    for (let i = 0; i < failLimit; i += 1) {
      expect((await pair(s, { code: "0".repeat(32) })).status).toBe(401);
    }
    const blocked = await pair(s, { code });
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toMatchObject({ error: "RATE_LIMITED" });
    s.advance(failWindowMs + 1);
    expect((await pair(s, { code })).status).toBe(201);
  });

  test("codes of the wrong shape count as guesses too", async () => {
    const s = await start();
    const code = newCode(s);
    for (let i = 0; i < s.config.pairing.failLimit; i += 1) {
      expect((await pair(s, { code: "not a code" })).status).toBe(401);
    }
    expect((await pair(s, { code })).status).toBe(429);
  });

  test("a successful pairing does not count as a failure", async () => {
    const s = await start();
    for (let i = 0; i < s.config.pairing.failLimit + 5; i += 1) {
      expect((await pair(s, { code: newCode(s) })).status).toBe(201);
    }
  });
});

describe("what must not leak", () => {
  test("neither the code nor the token appears in any log line", async () => {
    const s = await start();
    const code = newCode(s);
    const res = await pair(s, { code, name: "비밀 이름" });
    const { token } = (await res.json()) as { token: string };
    await pair(s, { code: "1".repeat(32) });
    const all = s.logs.join("\n");
    for (const secret of [code, token, "비밀 이름", "1".repeat(32)]) {
      expect(all).not.toContain(secret);
    }
    expect(s.lines().some((l) => l.event === "paired")).toBe(true);
    expect(s.lines().some((l) => l.event === "pair-failed")).toBe(true);
  });

  test("the answer is never cached", async () => {
    const s = await start();
    const res = await pair(s, { code: newCode(s) });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("browsers and other routes", () => {
  test("the allowed web address may ask permission to POST, others may not", async () => {
    const s = await start();
    const ok = await fetch(`${s.url}/pair`, {
      method: "OPTIONS",
      headers: { origin: ORIGIN, "access-control-request-method": "POST" },
    });
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-methods")).toContain("POST");
    const other = await fetch(`${s.url}/pair`, {
      method: "OPTIONS",
      headers: { origin: "https://evil.example" },
    });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  test("an answer to the allowed web address carries its permission header", async () => {
    const s = await start();
    const res = await pair(s, { code: newCode(s) }, { origin: ORIGIN });
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });

  test("a GET on /pair is turned away like any route without a token", async () => {
    const s = await start();
    expect((await fetch(`${s.url}/pair`)).status).toBe(401);
  });

  test("the other routes still need a token, pairing did not open them", async () => {
    const s = await start();
    expect((await fetch(`${s.url}/ping`)).status).toBe(401);
    const put = await fetch(`${s.url}/places/p1`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(put.status).toBe(401);
  });

  test("a client that hangs up while pairing does not hurt the server", async () => {
    const s = await start();
    await new Promise<void>((resolve) => {
      const socket = connect(s.port, s.host, () => {
        socket.write(
          'POST /pair HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 500\r\n\r\n{"code"',
        );
        setTimeout(() => {
          socket.destroy();
          resolve();
        }, 50);
      });
    });
    await new Promise((r) => setTimeout(r, 100));
    expect((await pair(s, { code: newCode(s) })).status).toBe(201);
  });
});
