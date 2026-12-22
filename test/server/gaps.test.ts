import { spawn } from "node:child_process";
import { connect } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, test } from "vitest";
import { listChanges } from "../../src/server/store";
import { sharedConfig } from "../../src/shared/config";
import {
  jpeg,
  json,
  photoHeaders,
  placeBody,
  recordBody,
  startTestServer,
  type TestServer,
} from "./helpers";

const { sync } = sharedConfig;
const open: TestServer[] = [];
const start = async (
  overrides: Parameters<typeof startTestServer>[0] = {},
  options: Parameters<typeof startTestServer>[1] = {},
) => {
  const s = await startTestServer(overrides, options);
  open.push(s);
  return s;
};
afterEach(async () => {
  while (open.length > 0) {
    await open.pop()?.close();
  }
});

const putJson = (s: TestServer, path: string, body: unknown) =>
  fetch(`${s.url}${path}`, {
    method: "PUT",
    headers: { ...s.auth, "content-type": "application/json" },
    body: json(body),
  });

/** Sends raw text and returns what the server answers, or "" if it closes without an answer. */
const raw = (s: TestServer, text: string, waitMs = 1500) =>
  new Promise<string>((resolve) => {
    let got = "";
    const socket = connect(s.port, s.host, () => socket.write(text));
    socket.on("data", (d) => {
      got += String(d);
    });
    socket.on("error", () => undefined);
    socket.on("close", () => resolve(got));
    setTimeout(() => {
      socket.destroy();
      resolve(got);
    }, waitMs);
  });

describe("a body that arrives too slowly", () => {
  test("the connection is cut when the whole request takes longer than allowed", async () => {
    const s = await start({
      headersTimeoutMs: 200,
      requestTimeoutMs: 400,
      timeoutCheckIntervalMs: 100,
    });
    const closedAt = await new Promise<number | undefined>((resolve) => {
      const started = Date.now();
      const socket = connect(s.port, s.host, () => {
        // Complete headers, a promise of 1000 bytes, and then only 3 of them.
        socket.write(
          `PUT /records/r-1 HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${s.token}\r\n` +
            "Content-Type: application/json\r\nContent-Length: 1000\r\n\r\nabc",
        );
      });
      socket.resume();
      socket.on("error", () => undefined);
      socket.on("close", () => resolve(Date.now() - started));
      setTimeout(() => resolve(undefined), 3000);
    });
    expect(closedAt).toBeDefined();
    expect(s.db.get("select count(*) as n from records", [])?.n).toBe(0);
  });
});

describe("headers that are not normal", () => {
  test("two authorization headers are refused, not merged into a valid one", async () => {
    const s = await start();
    const answer = await raw(
      s,
      `GET /ping HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${s.token}\r\nAuthorization: Bearer ${s.token}\r\nConnection: close\r\n\r\n`,
    );
    expect(answer).toContain("401");
  });

  test("a value that merely says 'authorization' in another header is not a second authorization header", async () => {
    const s = await start();
    const answer = await raw(
      s,
      `GET /ping HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${s.token}\r\nX-Note: authorization\r\nConnection: close\r\n\r\n`,
    );
    expect(answer).toContain("200");
  });

  test("a header far too long is refused by the server and the server keeps working", async () => {
    const s = await start();
    const answer = await raw(
      s,
      `GET /ping HTTP/1.1\r\nHost: x\r\nX-Big: ${"a".repeat(100_000)}\r\nConnection: close\r\n\r\n`,
    );
    expect(answer).toContain("431");
    expect((await fetch(`${s.url}/ping`, { headers: s.auth })).status).toBe(
      200,
    );
  });

  test("a photo sent in chunks, with no length announced, is stored", async () => {
    const s = await start();
    const bytes = jpeg(40_000);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 10_000));
        controller.enqueue(bytes.slice(10_000));
        controller.close();
      },
    });
    const res = await fetch(`${s.url}/photos/ph-1`, {
      method: "PUT",
      headers: { ...s.auth, ...photoHeaders(bytes) },
      body,
      // Node needs this to send a stream.
      duplex: "half",
    });
    expect(res.status).toBe(201);
  });

  test("two requests sent back to back on one connection are both answered", async () => {
    const s = await start();
    const one = `GET /ping HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${s.token}\r\n\r\n`;
    const answer = await raw(
      s,
      one + one.replace("\r\n\r\n", "\r\nConnection: close\r\n\r\n"),
    );
    expect(answer.match(/HTTP\/1\.1 200/g)).toHaveLength(2);
  });

  test("an address with strange characters is a plain 404 or 400, never a crash", async () => {
    const s = await start();
    // /records/... is a real route, so a GET there is 405 (wrong method), not 404.
    for (const target of [
      "/%",
      "/%zz",
      "/\u0000",
      "/a b",
      "/records/%e0%a4%a",
    ]) {
      const answer = await raw(
        s,
        `GET ${target} HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${s.token}\r\nConnection: close\r\n\r\n`,
      );
      expect(answer, target).toMatch(/HTTP\/1\.1 (400|404|405)/);
    }
    expect((await fetch(`${s.url}/ping`, { headers: s.auth })).status).toBe(
      200,
    );
  });
});

describe("many at once", () => {
  // One hundred, not more: macOS holds only 128 connections waiting to be accepted, so 200 at the
  // same instant fail at the operating system, not in the server. One phone sends a few at a time.
  test("one hundred pings at once are all answered, each with its own request number", async () => {
    const s = await start();
    const results = await Promise.all(
      Array.from({ length: 100 }, () =>
        fetch(`${s.url}/ping`, { headers: s.auth }),
      ),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    const ids = new Set(
      results.map((r) => r.headers.get(sync.headers.requestId)),
    );
    expect(ids.size).toBe(100);
  });

  test("fifty different records at once are all stored once, with one change each", async () => {
    const s = await start();
    await putJson(s, "/places/p-1", placeBody());
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        putJson(s, `/records/r-${i}`, recordBody({ id: `r-${i}` })),
      ),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(s.db.get("select count(*) as n from records", [])?.n).toBe(50);
    expect(
      listChanges(s.db, 0, 1000).filter((c) => c.kind === "record"),
    ).toHaveLength(50);
  });

  test("the same record sent thirty times at once is stored once", async () => {
    const s = await start();
    await putJson(s, "/places/p-1", placeBody());
    const results = await Promise.all(
      Array.from({ length: 30 }, () =>
        putJson(s, "/records/r-1", recordBody()),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((c) => c === 201)).toHaveLength(1);
    expect(statuses.every((c) => c === 201 || c === 200)).toBe(true);
    expect(
      listChanges(s.db, 0, 1000).filter((c) => c.kind === "record"),
    ).toHaveLength(1);
  });
});

describe("the database is busy", () => {
  const putPlace = (s: TestServer) =>
    fetch(`${s.url}/places/p-1`, {
      method: "PUT",
      headers: { ...s.auth, "content-type": "application/json" },
      body: json(placeBody()),
    });

  test("while another program is writing for too long, a write is a 500 with a request number; afterwards it works again", async () => {
    const s = await start({}, { dbFile: true, busyTimeoutMs: 50 });
    const other = new DatabaseSync(s.dbPath);
    other.exec("begin exclusive");
    try {
      const started = Date.now();
      const busy = await putPlace(s);
      // It gave up after the short wait it was told to use, not after the long default one.
      expect(Date.now() - started).toBeLessThan(1000);
      expect(busy.status).toBe(500);
      expect(await busy.json()).toMatchObject({ error: "INTERNAL" });
      expect(
        s.lines().some((l) => l.level === "error" && l.stage === "store"),
      ).toBe(true);
    } finally {
      other.exec("rollback");
      other.close();
    }
    expect((await putPlace(s)).status).toBe(201);
  });

  // This one needs a real second program: while the server waits for the file, its own program is
  // stopped, so a timer in the same program could never let go of the lock.
  test("a short hold by another program is waited out, not an error", async () => {
    const s = await start({}, { dbFile: true, busyTimeoutMs: 3000 });
    const holder = spawn(
      process.execPath,
      [
        "-e",
        `const { DatabaseSync } = require("node:sqlite");
         const db = new DatabaseSync(process.argv[1]);
         db.exec("begin exclusive");
         console.log("locked");
         setTimeout(() => { db.exec("rollback"); db.close(); }, 300);`,
        s.dbPath,
      ],
      { stdio: ["ignore", "pipe", "ignore"] },
    );
    await new Promise<void>((resolve) => {
      holder.stdout.once("data", () => resolve());
    });
    const started = Date.now();
    const res = await putPlace(s);
    expect(res.status).toBe(201);
    expect(Date.now() - started).toBeGreaterThanOrEqual(200);
    holder.kill();
  });

  test("reading is not blocked by a writer, thanks to the write-ahead log", async () => {
    const s = await start({}, { dbFile: true, busyTimeoutMs: 50 });
    const other = new DatabaseSync(s.dbPath);
    other.exec("begin immediate");
    try {
      expect((await fetch(`${s.url}/ping`, { headers: s.auth })).status).toBe(
        200,
      );
    } finally {
      other.exec("rollback");
      other.close();
    }
  });

  test("a database file is opened in write-ahead mode, an in-memory one is not", async () => {
    const s = await start({}, { dbFile: true });
    expect(s.db.get("pragma journal_mode", [])?.journal_mode).toBe("wal");
    const memory = await start();
    expect(memory.db.get("pragma journal_mode", [])?.journal_mode).toBe(
      "memory",
    );
  });
});
