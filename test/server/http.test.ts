import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { listChanges } from "../../src/server/store";
import { sharedConfig } from "../../src/shared/config";
import {
  jpeg,
  json,
  ORIGIN,
  photoHeaders,
  placeBody,
  recordBody,
  startTestServer,
  type TestServer,
} from "./helpers";

const { sync } = sharedConfig;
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

const putJson = (
  s: TestServer,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  fetch(`${s.url}${path}`, {
    method: "PUT",
    headers: { ...s.auth, "content-type": "application/json", ...headers },
    body:
      typeof body === "string" || body instanceof Uint8Array
        ? body
        : json(body),
  });

const putPhoto = (s: TestServer, id: string, bytes: Uint8Array, extra = {}) =>
  fetch(`${s.url}/photos/${id}`, {
    method: "PUT",
    headers: { ...s.auth, ...photoHeaders(bytes, extra) },
    body: bytes,
  });

describe("ping and request numbers", () => {
  test("answers a device that has the token, and says which api version it speaks", async () => {
    const s = await start();
    const res = await fetch(`${s.url}/ping`, { headers: s.auth });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      apiVersion: sync.apiVersion,
    });
  });

  test("every answer carries a request number, and the same number is in the log", async () => {
    const s = await start();
    const a = await fetch(`${s.url}/ping`, { headers: s.auth });
    const b = await fetch(`${s.url}/ping`, { headers: s.auth });
    const idA = a.headers.get(sync.headers.requestId);
    expect(idA).toBeTruthy();
    expect(idA).not.toBe(b.headers.get(sync.headers.requestId));
    expect(
      s.lines().some((l) => l.requestId === idA && l.event === "request-done"),
    ).toBe(true);
  });

  test("answers are never cached and are not sniffed", async () => {
    const s = await start();
    const res = await fetch(`${s.url}/ping`, { headers: s.auth });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-type")).toContain("application/json");
  });
});

describe("who may come in", () => {
  test("no token, a wrong token, and a malformed header are all 401 with the same body shape", async () => {
    const s = await start();
    for (const headers of [
      {},
      { authorization: `Bearer ${"0".repeat(64)}` },
      { authorization: "Bearer" },
      { authorization: s.token },
    ] as Record<string, string>[]) {
      const res = await fetch(`${s.url}/ping`, { headers });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({
        error: "UNAUTHORIZED",
        requestId: res.headers.get(sync.headers.requestId),
      });
    }
  });

  test("a revoked device is turned away", async () => {
    const s = await start();
    s.db.run("update devices set revoked_at = 1", []);
    expect((await fetch(`${s.url}/ping`, { headers: s.auth })).status).toBe(
      401,
    );
  });

  test("a 3 MB upload with a wrong token still gets its 401 answer (the body is read first)", async () => {
    const s = await start();
    const bytes = jpeg(3 * 1024 * 1024);
    const res = await fetch(`${s.url}/photos/ph-1`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${"0".repeat(64)}`,
        ...photoHeaders(bytes),
      },
      body: bytes,
    });
    expect(res.status).toBe(401);
  });

  test("a path that does not exist is 401 without a token, so strangers learn nothing about routes", async () => {
    const s = await start();
    expect((await fetch(`${s.url}/nothing`)).status).toBe(401);
    expect((await fetch(`${s.url}/nothing`, { headers: s.auth })).status).toBe(
      404,
    );
  });
});

describe("routes", () => {
  test("wrong method on a known path is 405 with the allowed methods", async () => {
    const s = await start();
    const res = await fetch(`${s.url}/records/r-1`, {
      method: "DELETE",
      headers: s.auth,
    });
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("PUT");
    expect(await res.json()).toMatchObject({ error: "METHOD_NOT_ALLOWED" });
  });

  test("odd paths are 404", async () => {
    const s = await start();
    for (const path of [
      "/photos/",
      "/photos/a/b",
      "/ping/",
      "//ping",
      "/records",
    ]) {
      const res = await fetch(`${s.url}${path}`, {
        method: "PUT",
        headers: s.auth,
      });
      expect(res.status, path).toBe(404);
    }
  });

  test("an id that is not allowed is 400 before anything is read from the body", async () => {
    const s = await start();
    for (const id of [
      "..%2f..%2fetc",
      "a%20b",
      "a".repeat(sync.idMaxLength + 1),
      "%00",
    ]) {
      const res = await putJson(s, `/records/${id}`, recordBody());
      expect(res.status, id).toBe(400);
      expect(await res.json()).toMatchObject({ error: "INVALID_ID" });
    }
  });
});

describe("browser rules (CORS)", () => {
  test("the allowed origin is answered to, and only it", async () => {
    const s = await start();
    const ok = await fetch(`${s.url}/ping`, {
      headers: { ...s.auth, origin: ORIGIN },
    });
    expect(ok.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(ok.headers.get("vary")).toContain("Origin");
    expect(ok.headers.get("access-control-expose-headers")).toContain(
      sync.headers.requestId,
    );
    const other = await fetch(`${s.url}/ping`, {
      headers: { ...s.auth, origin: "https://evil.example" },
    });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  test("the wildcard is never sent, even with no origin header", async () => {
    const s = await start();
    const res = await fetch(`${s.url}/ping`, { headers: s.auth });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  test("a preflight from the allowed origin needs no token and lists what the phone sends", async () => {
    const s = await start();
    const res = await fetch(`${s.url}/photos/ph-1`, {
      method: "OPTIONS",
      headers: { origin: ORIGIN, "access-control-request-method": "PUT" },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const allowed = res.headers.get("access-control-allow-headers") ?? "";
    for (const name of [
      "authorization",
      "content-type",
      sync.headers.sha256,
      sync.headers.width,
    ]) {
      expect(allowed).toContain(name);
    }
    expect(res.headers.get("access-control-allow-methods")).toContain("PUT");
  });

  test("a preflight from another origin gets no permission", async () => {
    const s = await start();
    const res = await fetch(`${s.url}/photos/ph-1`, {
      method: "OPTIONS",
      headers: {
        origin: "https://evil.example",
        "access-control-request-method": "PUT",
      },
    });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("photos", () => {
  test("stores the bytes as a file and the facts in the database", async () => {
    const s = await start();
    const bytes = jpeg(2000);
    const res = await putPhoto(s, "ph-1", bytes);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ status: "created" });
    expect(new Uint8Array(readFileSync(join(s.photoDir, "ph-1.jpg")))).toEqual(
      bytes,
    );
    expect(
      s.db.get("select bytes, width from photos where id = 'ph-1'", []),
    ).toEqual({
      bytes: 2000,
      width: 640,
    });
    expect(listChanges(s.db, 0, 10).map((c) => c.kind)).toEqual(["photo"]);
  });

  test("sending the same photo again is 200 already-had and changes nothing", async () => {
    const s = await start();
    const bytes = jpeg(500);
    await putPhoto(s, "ph-1", bytes);
    const again = await putPhoto(s, "ph-1", bytes);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ status: "already-had" });
    expect(listChanges(s.db, 0, 10)).toHaveLength(1);
  });

  test("other bytes under the same id are 409 and the stored photo stays as it was", async () => {
    const s = await start();
    const first = jpeg(500, 1);
    await putPhoto(s, "ph-1", first);
    const res = await putPhoto(s, "ph-1", jpeg(500, 2));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "PHOTO_CONFLICT" });
    expect(new Uint8Array(readFileSync(join(s.photoDir, "ph-1.jpg")))).toEqual(
      first,
    );
  });

  test("a checksum that does not match the bytes is 400 and nothing is kept", async () => {
    const s = await start();
    const bytes = jpeg(500);
    const res = await putPhoto(s, "ph-1", bytes, {
      [sync.headers.sha256]: "b".repeat(64),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "HASH_MISMATCH" });
    expect(existsSync(join(s.photoDir, "ph-1.jpg"))).toBe(false);
    expect(s.db.get("select count(*) as n from photos", [])?.n).toBe(0);
  });

  test("missing or wrong facts about the photo are 400", async () => {
    const s = await start();
    const bytes = jpeg(500);
    const wrong: Record<string, string>[] = [
      { [sync.headers.width]: "" },
      { [sync.headers.width]: "12px" },
      { [sync.headers.height]: "99999" },
      { [sync.headers.contentType]: "image/png" },
      { [sync.headers.createdAt]: "-5" },
    ];
    for (const extra of wrong) {
      const res = await putPhoto(s, "ph-1", bytes, extra);
      expect(res.status, JSON.stringify(extra)).toBe(400);
    }
    expect(s.db.get("select count(*) as n from photos", [])?.n).toBe(0);
  });

  test("an empty body, and text that only claims to be a picture, are 400", async () => {
    const s = await start();
    expect((await putPhoto(s, "ph-1", new Uint8Array())).status).toBe(400);
    const text = new TextEncoder().encode("not a picture at all");
    const res = await putPhoto(s, "ph-2", text);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "INVALID_PHOTO" });
    expect(existsSync(join(s.photoDir, "ph-2.jpg"))).toBe(false);
  });

  test("a photo of the biggest allowed size is kept, one byte more is 413 and nothing is stored", async () => {
    const s = await start();
    expect((await putPhoto(s, "big", jpeg(sync.maxPhotoBytes))).status).toBe(
      201,
    );
    const res = await putPhoto(s, "toobig", jpeg(sync.maxPhotoBytes + 1));
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: "TOO_BIG" });
    expect(existsSync(join(s.photoDir, "toobig.jpg"))).toBe(false);
  });

  test("a body far beyond the limit is refused, the connection is dropped, and the server keeps working", async () => {
    const s = await start({
      drainLimitBytes: sync.maxPhotoBytes + 1024 * 1024,
    });
    const huge = jpeg(sync.maxPhotoBytes + 4 * 1024 * 1024);
    const res = await putPhoto(s, "huge", huge).catch((e) => e as Error);
    // Either the 413 arrives or the connection is cut; both are fine, a crash is not.
    if (res instanceof Response) {
      expect(res.status).toBe(413);
    }
    expect(existsSync(join(s.photoDir, "huge.jpg"))).toBe(false);
    expect((await fetch(`${s.url}/ping`, { headers: s.auth })).status).toBe(
      200,
    );
  });

  test("six identical uploads at once end with one created and five already had", async () => {
    const s = await start();
    const bytes = jpeg(100_000);
    const results = await Promise.all(
      Array.from({ length: 6 }, () => putPhoto(s, "ph-1", bytes)),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 200, 200, 200, 200, 201]);
    expect(listChanges(s.db, 0, 10)).toHaveLength(1);
  });

  test("six different uploads under one id at once: one wins, five conflict", async () => {
    const s = await start();
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        putPhoto(s, "ph-1", jpeg(1000, i + 1)),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409, 409]);
    const stored = s.db.get(
      "select sha256 from photos where id = 'ph-1'",
      [],
    )?.sha256;
    const onDisk = new Uint8Array(readFileSync(join(s.photoDir, "ph-1.jpg")));
    const { sha256Hex } = await import("../../src/server/hash");
    expect(sha256Hex(onDisk)).toBe(stored);
  });

  test("a leftover file from an earlier crash (file but no database row) does not block the upload", async () => {
    const s = await start();
    await s.photos.write("ph-1", jpeg(10, 9));
    const bytes = jpeg(500, 3);
    expect((await putPhoto(s, "ph-1", bytes)).status).toBe(201);
    expect(new Uint8Array(readFileSync(join(s.photoDir, "ph-1.jpg")))).toEqual(
      bytes,
    );
  });

  test("a row whose file has gone missing is repaired by sending the photo again", async () => {
    const s = await start();
    const bytes = jpeg(500);
    await putPhoto(s, "ph-1", bytes);
    rmSync(join(s.photoDir, "ph-1.jpg"));
    const res = await putPhoto(s, "ph-1", bytes);
    expect(res.status).toBe(200);
    expect(new Uint8Array(readFileSync(join(s.photoDir, "ph-1.jpg")))).toEqual(
      bytes,
    );
  });

  test("if the file cannot be written the answer is 500 and no database row is left", async () => {
    const s = await start();
    writeFileSync(s.photoDir, "a file where the folder should be");
    const res = await putPhoto(s, "ph-1", jpeg(500));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "INTERNAL",
      requestId: res.headers.get(sync.headers.requestId),
    });
    expect(s.db.get("select count(*) as n from photos", [])?.n).toBe(0);
    expect(s.lines().find((l) => l.level === "error")).toMatchObject({
      stage: "photo-file",
    });
  });
});

describe("places and records", () => {
  test("photo, place, record in order: created, then the same again is already had", async () => {
    const s = await start();
    await putPhoto(s, "ph-1", jpeg(100));
    const place = await putJson(
      s,
      "/places/p-1",
      placeBody({ photoId: "ph-1" }),
    );
    expect(place.status).toBe(201);
    const record = await putJson(
      s,
      "/records/r-1",
      recordBody({ itemPhotoId: "ph-1" }),
    );
    expect(record.status).toBe(201);
    expect(await record.json()).toEqual({ status: "created" });
    const again = await putJson(
      s,
      "/records/r-1",
      recordBody({ itemPhotoId: "ph-1" }),
    );
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ status: "already-had" });
  });

  test("a newer version is updated, an older one is stale", async () => {
    const s = await start();
    await putJson(s, "/places/p-1", placeBody());
    const newer = await putJson(
      s,
      "/places/p-1",
      placeBody({ name: "책상", updatedAt: 150 }),
    );
    expect(newer.status).toBe(200);
    expect(await newer.json()).toEqual({ status: "updated" });
    const older = await putJson(
      s,
      "/places/p-1",
      placeBody({ name: "옛날", updatedAt: 120 }),
    );
    expect(await older.json()).toEqual({ status: "stale" });
    expect(s.db.get("select name from places", [])?.name).toBe("책상");
  });

  test("a record that points at a place or photo that has not arrived is 409 and nothing is stored", async () => {
    const s = await start();
    const res = await putJson(s, "/records/r-1", recordBody());
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "MISSING_REFERENCE" });
    expect(s.db.get("select count(*) as n from records", [])?.n).toBe(0);
  });

  test("a deletion arrives as an update and shows in the change list", async () => {
    const s = await start();
    await putJson(s, "/places/p-1", placeBody());
    await putJson(
      s,
      "/places/p-1",
      placeBody({ updatedAt: 300, deletedAt: 300 }),
    );
    expect(listChanges(s.db, 0, 10).at(-1)).toMatchObject({
      kind: "place",
      deleted: true,
    });
  });

  test("the body must be JSON: other or missing content types are 415", async () => {
    const s = await start();
    for (const type of [
      "text/plain",
      "application/x-www-form-urlencoded",
      "",
    ]) {
      const res = await fetch(`${s.url}/places/p-1`, {
        method: "PUT",
        headers: {
          ...s.auth,
          ...(type === "" ? {} : { "content-type": type }),
        },
        body: json(placeBody()),
      });
      expect(res.status, type).toBe(415);
    }
    const withCharset = await putJson(s, "/places/p-1", placeBody(), {
      "content-type": "application/json; charset=utf-8",
    });
    expect(withCharset.status).toBe(201);
  });

  test("broken JSON, wrong shapes and invalid text are 400 and the server stays up", async () => {
    const s = await start();
    const bodies: (string | Uint8Array)[] = [
      "{",
      "",
      "null",
      "[]",
      '"text"',
      "5",
      new Uint8Array([0xff, 0xfe, 0xfd]),
      "[".repeat(30_000),
    ];
    for (const body of bodies) {
      const res = await putJson(s, "/places/p-1", body as string);
      expect(res.status, String(body).slice(0, 20)).toBe(400);
      expect(await res.json()).toMatchObject({ error: "INVALID_BODY" });
    }
    expect((await fetch(`${s.url}/ping`, { headers: s.auth })).status).toBe(
      200,
    );
  });

  test("a JSON body over the limit is 413", async () => {
    const s = await start();
    const res = await putJson(
      s,
      "/places/p-1",
      placeBody({ filler: "x".repeat(s.config.maxJsonBytes) }),
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: "TOO_BIG" });
  });

  test("a body for another id, or with an empty name, is 400 with the contract's code", async () => {
    const s = await start();
    const mismatch = await putJson(s, "/places/p-2", placeBody());
    expect(await mismatch.json()).toMatchObject({ error: "ID_MISMATCH" });
    const empty = await putJson(s, "/places/p-1", placeBody({ name: "   " }));
    expect(await empty.json()).toMatchObject({ error: "NAME_EMPTY" });
  });

  test("fields the server does not know are left out, and only their names are logged", async () => {
    const s = await start();
    const res = await putJson(
      s,
      "/places/p-1",
      placeBody({ futureField: "SECRET-VALUE" }),
    );
    expect(res.status).toBe(201);
    expect(JSON.stringify(s.db.all("select * from places", []))).not.toContain(
      "SECRET-VALUE",
    );
    const line = s.lines().find((l) => l.event === "ignored-fields");
    expect(line).toMatchObject({
      fields: ["futureField"],
      kind: "place",
      id: "p-1",
    });
    expect(s.logs.join("\n")).not.toContain("SECRET-VALUE");
  });
});

describe("what the log keeps to itself", () => {
  test("no token and no item or place name appears in any log line", async () => {
    const s = await start();
    await putPhoto(s, "ph-1", jpeg(100));
    await putJson(s, "/places/p-1", placeBody({ name: "비밀 서랍" }));
    await putJson(s, "/records/r-1", recordBody({ name: "비밀 여권" }));
    await fetch(`${s.url}/ping`, {
      headers: { authorization: "Bearer wrong-token-value" },
    });
    const all = s.logs.join("\n");
    for (const secret of [
      s.token,
      "비밀 서랍",
      "비밀 여권",
      "wrong-token-value",
    ]) {
      expect(all).not.toContain(secret);
    }
    expect(s.lines().length).toBeGreaterThan(0);
  });
});

describe("when something inside breaks", () => {
  test("a broken database is 500 with only the request number, and the cause is in the log", async () => {
    const s = await start();
    s.db.close();
    const res = await fetch(`${s.url}/ping`, { headers: s.auth });
    expect(res.status).toBe(500);
    const requestId = res.headers.get(sync.headers.requestId);
    expect(await res.json()).toEqual({ error: "INTERNAL", requestId });
    const line = s
      .lines()
      .find((l) => l.level === "error" && l.requestId === requestId);
    expect(line).toMatchObject({ stage: "auth" });
    expect(typeof line?.cause).toBe("string");
  });

  test("a client that hangs up in the middle of an upload does not hurt the server", async () => {
    const s = await start();
    await new Promise<void>((resolve) => {
      const socket = connect(s.port, s.host, () => {
        socket.write(
          `PUT /photos/ph-1 HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${s.token}\r\n` +
            `Content-Length: 100000\r\nContent-Type: image/jpeg\r\n\r\nabc`,
        );
        setTimeout(() => {
          socket.destroy();
          resolve();
        }, 50);
      });
    });
    await new Promise((r) => setTimeout(r, 100));
    expect((await fetch(`${s.url}/ping`, { headers: s.auth })).status).toBe(
      200,
    );
    expect(
      s.lines().some((l) => l.event === "client-aborted" && l.stage === "body"),
    ).toBe(true);
    expect(existsSync(join(s.photoDir, "ph-1.jpg"))).toBe(false);
  });

  test("a refused upload is answered only after its body has been read, so a browser can show the answer", async () => {
    const s = await start();
    const total = 200_000;
    const first = 50_000;
    const reply = await new Promise<{ early: boolean; text: string }>(
      (resolve) => {
        let text = "";
        let early = false;
        let restSent = false;
        const socket = connect(s.port, s.host, () => {
          socket.write(
            `PUT /photos/ph-1 HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${"0".repeat(64)}\r\n` +
              `Content-Length: ${total}\r\nContent-Type: image/jpeg\r\n\r\n`,
          );
          socket.write(Buffer.alloc(first));
          setTimeout(() => {
            restSent = true;
            socket.write(Buffer.alloc(total - first));
          }, 300);
        });
        socket.on("data", (d) => {
          text += String(d);
          if (!restSent) {
            early = true;
          }
          if (text.includes("\r\n\r\n")) {
            socket.destroy();
            resolve({ early, text });
          }
        });
      },
    );
    expect(reply.early).toBe(false);
    expect(reply.text).toContain("401");
    expect(reply.text.toLowerCase()).toContain("www-authenticate: bearer");
  });

  test("a body far past the drain limit is answered with 413 and the connection is told to close", async () => {
    const s = await start({ drainLimitBytes: sync.maxPhotoBytes + 1024 });
    const total = sync.maxPhotoBytes + 3 * 1024 * 1024;
    const text = await new Promise<string>((resolve) => {
      let got = "";
      const socket = connect(s.port, s.host, () => {
        socket.write(
          `PUT /photos/ph-1 HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${s.token}\r\n` +
            `Content-Length: ${total}\r\nContent-Type: image/jpeg\r\n\r\n`,
        );
        const chunk = Buffer.alloc(64 * 1024);
        const timer = setInterval(() => {
          if (socket.destroyed) {
            clearInterval(timer);
            return;
          }
          socket.write(chunk);
        }, 1);
        socket.on("close", () => {
          clearInterval(timer);
          resolve(got);
        });
      });
      socket.on("error", () => undefined);
      socket.on("data", (d) => {
        got += String(d);
      });
      setTimeout(() => resolve(got), 5000);
    });
    expect(text).toContain("413");
    expect(text.toLowerCase()).toContain("connection: close");
  });

  /** Sends an upload past the drain limit and hands back the socket once the refusal has arrived. */
  const refusedUpload = (s: TestServer, total = 64 * 1024 * 1024) =>
    new Promise<{ socket: ReturnType<typeof connect>; errors: string[] }>(
      (resolve) => {
        const errors: string[] = [];
        let got = "";
        // Half open: the client goes on sending after the server has said all it will say.
        const socket = connect(
          { port: s.port, host: s.host, allowHalfOpen: true },
          () => {
            socket.write(
              `PUT /photos/ph-1 HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${s.token}\r\n` +
                `Content-Length: ${total}\r\nContent-Type: image/jpeg\r\n\r\n`,
            );
            socket.write(Buffer.alloc(64 * 1024));
          },
        );
        socket.on("error", (e) => errors.push(e.message));
        socket.on("data", (d) => {
          const had = got.includes("413");
          got += String(d);
          if (!had && got.includes("413")) {
            resolve({ socket, errors });
          }
        });
      },
    );

  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

  test("after refusing a body, what is still being sent is read for a while, so no reset erases the answer", async () => {
    const s = await start({ drainLimitBytes: 1024, lingerMs: 2000 });
    const { socket, errors } = await refusedUpload(s);
    for (let i = 0; i < 3; i++) {
      await pause(100);
      socket.write(Buffer.alloc(64 * 1024));
    }
    await pause(100);
    expect(errors).toEqual([]);
    socket.destroy();
  });

  test("what is still being sent is really taken in, not left to pile up", async () => {
    const s = await start({ drainLimitBytes: 1024, lingerMs: 3000 });
    const { socket, errors } = await refusedUpload(s);
    // Far more than the buffers between the two ends hold: it only goes through if it is read.
    const taken = await Promise.race([
      new Promise<boolean>((r) =>
        socket.write(Buffer.alloc(32 * 1024 * 1024), (e) => r(!e)),
      ),
      pause(2000).then(() => false),
    ]);
    expect(taken).toBe(true);
    expect(errors).toEqual([]);
    socket.destroy();
  });

  test("a request that follows a refused body on the same connection is not carried out", async () => {
    const s = await start({ drainLimitBytes: 1024, lingerMs: 500 });
    const total = 128 * 1024;
    const { socket } = await refusedUpload(s, total);
    // A new place needs nothing else to exist, so carrying it out would leave a trace.
    const place = JSON.stringify(placeBody());
    // The rest of the refused body, and straight after it a request with a good token.
    socket.write(Buffer.alloc(total - 64 * 1024));
    socket.write(
      `PUT /places/p-1 HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${s.token}\r\n` +
        `Content-Type: application/json\r\nContent-Length: ${Buffer.byteLength(place)}\r\n\r\n${place}`,
    );
    await pause(800);
    socket.destroy();
    expect(listChanges(s.db, 0, 10)).toEqual([]);
  });

  test("a sender that does not stop is cut off when that while is over", async () => {
    const s = await start({ drainLimitBytes: 1024, lingerMs: 300 });
    const { socket } = await refusedUpload(s);
    const answered = Date.now();
    const sending = setInterval(() => socket.write(Buffer.alloc(1024)), 10);
    await new Promise((r) => socket.once("close", r));
    clearInterval(sending);
    const lasted = Date.now() - answered;
    expect(lasted).toBeGreaterThanOrEqual(200);
    expect(lasted).toBeLessThan(2000);
  });

  test("a client that sends headers very slowly is cut off", async () => {
    const s = await start({
      headersTimeoutMs: 300,
      timeoutCheckIntervalMs: 100,
    });
    const closed = await new Promise<boolean>((resolve) => {
      const socket = connect(s.port, s.host, () =>
        socket.write("GET /ping HTTP/1.1\r\nHost: x\r\n"),
      );
      // Without reading, the socket never reports that it closed.
      socket.resume();
      socket.on("close", () => resolve(true));
      setTimeout(() => resolve(false), 3000);
    });
    expect(closed).toBe(true);
  });

  test("the timeouts from the settings are applied to the server", async () => {
    const s = await start({ headersTimeoutMs: 1234, requestTimeoutMs: 5678 });
    expect(s.server.headersTimeout).toBe(1234);
    expect(s.server.requestTimeout).toBe(5678);
  });
});
