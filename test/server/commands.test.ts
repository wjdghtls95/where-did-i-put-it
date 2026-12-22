import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { authenticate, createDevice } from "../../src/server/auth";
import { runCli } from "../../src/server/cli";
import { serverDefaults } from "../../src/server/config";
import { DB_VERSION, openDatabase } from "../../src/server/db";
import { redeemPairingCode } from "../../src/server/pairing";
import { DB_FILE_NAME, openDataDatabase } from "../../src/server/start";
import { sharedConfig } from "../../src/shared/config";
import { ORIGIN } from "./helpers";

const { env: names } = serverDefaults;
const PUBLIC_URL = "https://my-mac.example.ts.net:8443";

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const port = (probe.address() as { port: number }).port;
      probe.close(() => resolve(port));
    });
  });

function fakeProcess() {
  const out: string[] = [];
  const err: string[] = [];
  const exits: number[] = [];
  const handlers: (() => void)[] = [];
  return {
    out,
    err,
    exits,
    handlers,
    io: {
      stdout: (line: string) => out.push(line),
      stderr: (line: string) => err.push(line),
      onSignal: (handler: () => void) => handlers.push(handler),
      exit: (code: number) => exits.push(code),
    },
  };
}

const newDataDir = () => join(mkdtempSync(join(tmpdir(), "wdip-cmd-")), "data");
let seed = 0;
const deps = {
  now: () => Date.now(),
  randomBytes: (n: number) => {
    seed = (seed % 250) + 1;
    return new Uint8Array(n).fill(seed);
  },
};

const envFor = async (dataDir: string, extra: Record<string, string> = {}) => ({
  [names.dataDir]: dataDir,
  [names.port]: String(await freePort()),
  [names.allowedOrigin]: ORIGIN,
  [names.publicUrl]: PUBLIC_URL,
  ...extra,
});

const run = async (
  dataDir: string,
  args: string[],
  extra: Record<string, string> = {},
  options: { noDatabase?: boolean; busyTimeoutMs?: number } = {},
) => {
  if (!options.noDatabase && !existsSync(join(dataDir, DB_FILE_NAME))) {
    // As if the server had run once: the commands work on a database that is already there.
    openDataDatabase(dataDir).close();
  }
  const p = fakeProcess();
  await runCli(await envFor(dataDir, extra), p.io, args, {
    ...deps,
    ...(options.busyTimeoutMs === undefined
      ? {}
      : { busyTimeoutMs: options.busyTimeoutMs }),
  });
  return p;
};

/** Another program that holds the database's write lock for a while, so a command cannot write. */
function holdLock(dbPath: string, ms: number): Promise<() => void> {
  const holder = spawn(
    process.execPath,
    [
      "-e",
      `const { DatabaseSync } = require("node:sqlite");
       const db = new DatabaseSync(process.argv[1]);
       db.exec("begin exclusive");
       console.log("locked");
       setTimeout(() => { db.exec("rollback"); db.close(); }, ${ms});`,
      dbPath,
    ],
    { stdio: ["ignore", "pipe", "ignore"] },
  );
  return new Promise((resolve) => {
    holder.stdout.once("data", () => resolve(() => holder.kill()));
  });
}

const linkOf = (out: string[]) =>
  out.find((l) => l.startsWith("PAIR_LINK "))?.slice("PAIR_LINK ".length);

describe("pair", () => {
  test("prints a link to the app with the server address and a code, and makes the code", async () => {
    const dataDir = newDataDir();
    const p = await run(dataDir, ["pair"]);
    const link = linkOf(p.out);
    expect(link).toBeDefined();
    const url = new URL(link ?? "");
    expect(url.origin).toBe(ORIGIN);
    const fragment = new URLSearchParams(url.hash.slice(1));
    expect(fragment.get("server")).toBe(PUBLIC_URL);
    const code = fragment.get("code") ?? "";
    expect(code).toMatch(sharedConfig.sync.pairing.codePattern);
    expect(p.exits).toEqual([0]);
    expect(p.handlers).toHaveLength(0);

    const db = openDatabase(join(dataDir, DB_FILE_NAME));
    expect(db.get("select count(*) as n from pairing_codes", [])?.n).toBe(1);
    // The printed code really works.
    const redeemed = redeemPairingCode(db, code, "phone", deps);
    expect(redeemed.ok).toBe(true);
    db.close();
  });

  test("says when the code stops working", async () => {
    const p = await run(newDataDir(), ["pair"]);
    const expires = p.out.find((l) => l.startsWith("PAIR_EXPIRES "));
    expect(expires).toBeDefined();
    const at = Date.parse(expires?.slice("PAIR_EXPIRES ".length) ?? "");
    const wait = at - Date.now();
    expect(wait).toBeGreaterThan(serverDefaults.pairing.ttlMs - 5000);
    expect(wait).toBeLessThanOrEqual(serverDefaults.pairing.ttlMs);
  });

  test("the code is only in the link line, never in an error line", async () => {
    const p = await run(newDataDir(), ["pair"]);
    expect(p.err).toEqual([]);
  });

  test("without a good public address it makes nothing and says which setting is wrong", async () => {
    for (const bad of [
      "",
      "http://192.168.0.5:8443",
      "my-mac",
      "ftp://x.ts.net",
    ]) {
      const dataDir = newDataDir();
      const p = await run(dataDir, ["pair"], { [names.publicUrl]: bad });
      expect(p.err, bad).toEqual([`PUBLIC_URL_INVALID (${names.publicUrl})`]);
      expect(p.exits).toEqual([1]);
      expect(p.out).toEqual([]);
    }
  });

  test("a missing public address is the same problem", async () => {
    const dataDir = newDataDir();
    const env = await envFor(dataDir);
    delete (env as Record<string, string | undefined>)[names.publicUrl];
    const p = fakeProcess();
    await runCli(env, p.io, ["pair"], deps);
    expect(p.err).toEqual([`PUBLIC_URL_INVALID (${names.publicUrl})`]);
  });

  test("two codes made in a row are different", async () => {
    const dataDir = newDataDir();
    const a = linkOf((await run(dataDir, ["pair"])).out);
    const b = linkOf((await run(dataDir, ["pair"])).out);
    expect(a).not.toBe(b);
  });
});

describe("devices and revoke", () => {
  const withDevices = async () => {
    const dataDir = newDataDir();
    const db = openDataDatabase(dataDir);
    const first = redeemDevice(db, "old phone", 1000);
    const second = redeemDevice(db, "new phone", 2000);
    redeemDevice(db, "third phone", 3000);
    db.close();
    return { dataDir, first, second };
  };
  // The creation order (old, new, third) is neither the order of the ids nor its reverse, so a
  // list sorted by id in either direction would be caught.
  const ids: Record<string, string> = {
    "old phone": "d-b-old",
    "new phone": "d-c-new",
    "third phone": "d-a-third",
  };
  const idOf = (name: string) => ids[name] ?? name;
  function redeemDevice(
    db: ReturnType<typeof openDatabase>,
    name: string,
    createdAt: number,
  ) {
    db.run(
      "insert into devices (id, name, token_hash, created_at) values (?, ?, ?, ?)",
      [idOf(name), name, `hash-of-${name}`, createdAt],
    );
    return idOf(name);
  }

  test("devices lists each device with its state, and nothing secret", async () => {
    const { dataDir } = await withDevices();
    const p = await run(dataDir, ["devices"]);
    expect(p.out).toEqual([
      "DEVICE d-b-old\tactive\told phone\t1970-01-01T00:00:01.000Z",
      "DEVICE d-c-new\tactive\tnew phone\t1970-01-01T00:00:02.000Z",
      "DEVICE d-a-third\tactive\tthird phone\t1970-01-01T00:00:03.000Z",
    ]);
    expect(p.out.join("\n")).not.toContain("hash-of");
    expect(p.exits).toEqual([0]);
  });

  test("with no devices it prints nothing and still succeeds", async () => {
    const p = await run(newDataDir(), ["devices"]);
    expect(p.out).toEqual([]);
    expect(p.exits).toEqual([0]);
  });

  test("revoke stops a device and devices shows it as revoked", async () => {
    const { dataDir, first } = await withDevices();
    const p = await run(dataDir, ["revoke", first]);
    expect(p.out).toEqual([`REVOKED ${first}`]);
    expect(p.exits).toEqual([0]);
    const after = await run(dataDir, ["devices"]);
    expect(after.out[0]).toContain("revoked");
    expect(after.out[1]).toContain("active");
  });

  test("a revoked device's token is no longer accepted, the others still are", async () => {
    const dataDir = newDataDir();
    const db = openDataDatabase(dataDir);
    const mk = (name: string) => createDevice(db, name, deps);
    const gone = mk("gone");
    const kept = mk("kept");
    db.close();
    await run(dataDir, ["revoke", gone.id]);
    const check = openDatabase(join(dataDir, DB_FILE_NAME));
    expect(authenticate(check, `Bearer ${gone.token}`).ok).toBe(false);
    expect(authenticate(check, `Bearer ${kept.token}`).ok).toBe(true);
    check.close();
  });

  test("revoking a device that is not there is an error and changes nothing", async () => {
    const { dataDir } = await withDevices();
    const p = await run(dataDir, ["revoke", "d-nope"]);
    expect(p.err).toEqual(["NOT_FOUND"]);
    expect(p.exits).toEqual([1]);
    expect(
      (await run(dataDir, ["devices"])).out.every((l) => l.includes("active")),
    ).toBe(true);
  });

  test("revoke without an id explains how to use it", async () => {
    const p = await run(newDataDir(), ["revoke"]);
    expect(p.err).toEqual(["USAGE revoke <deviceId>"]);
    expect(p.exits).toEqual([1]);
  });

  test("an id made of strange text is just not found", async () => {
    const { dataDir } = await withDevices();
    const p = await run(dataDir, ["revoke", "'; drop table devices; --"]);
    expect(p.err).toEqual(["NOT_FOUND"]);
    expect((await run(dataDir, ["devices"])).out).toHaveLength(3);
  });
});

describe("commands never invent a database", () => {
  test("a data folder that was never used is reported, and nothing is created", async () => {
    for (const args of [["pair"], ["devices"], ["revoke", "d-1"]]) {
      const dataDir = newDataDir();
      const p = await run(dataDir, args, {}, { noDatabase: true });
      expect(p.err, args.join(" ")).toEqual([`NO_DATABASE (${names.dataDir})`]);
      expect(p.out).toEqual([]);
      expect(p.exits).toEqual([1]);
      expect(existsSync(dataDir)).toBe(false);
    }
  });
});

describe("a command asks only for the settings it uses", () => {
  const onlyDataDir = (dataDir: string) => ({ [names.dataDir]: dataDir });

  test("devices and revoke work with the data folder alone, even if other settings are wrong", async () => {
    const dataDir = newDataDir();
    openDataDatabase(dataDir).close();
    for (const args of [["devices"], ["revoke", "d-nope"]]) {
      const p = fakeProcess();
      await runCli(
        {
          ...onlyDataDir(dataDir),
          [names.port]: "not-a-port",
          [names.host]: "0.0.0.0",
          [names.allowedOrigin]: "*",
        },
        p.io,
        args,
        deps,
      );
      expect(p.err.some((l) => l.includes("PORT_INVALID"))).toBe(false);
      expect(p.err.some((l) => l.includes("HOST_NOT_LOOPBACK"))).toBe(false);
    }
  });

  test("an unknown command is reported even when no setting is given", async () => {
    const p = fakeProcess();
    await runCli({}, p.io, ["paire"], deps);
    expect(p.err).toEqual([
      "UNKNOWN_COMMAND paire",
      "COMMANDS pair | devices | revoke <deviceId>",
    ]);
  });

  test("pair also needs the address of the app, and says so", async () => {
    const dataDir = newDataDir();
    openDataDatabase(dataDir).close();
    const p = fakeProcess();
    await runCli(
      { ...onlyDataDir(dataDir), [names.publicUrl]: PUBLIC_URL },
      p.io,
      ["pair"],
      deps,
    );
    expect(p.err).toEqual([`ORIGIN_INVALID (${names.allowedOrigin})`]);
    expect(p.exits).toEqual([1]);
  });

  test("without the data folder every command says so", async () => {
    const p = fakeProcess();
    await runCli({}, p.io, ["devices"], deps);
    expect(p.err).toEqual([`DATA_DIR_MISSING (${names.dataDir})`]);
  });
});

describe("a command that cannot finish says so", () => {
  test("when the database is held by another program, the failure is printed and nothing is changed", async () => {
    const dataDir = newDataDir();
    const db = openDataDatabase(dataDir);
    db.run(
      "insert into devices (id, name, token_hash, created_at) values ('d-keep', 'phone', 'h', 1)",
      [],
    );
    db.close();
    const release = await holdLock(join(dataDir, DB_FILE_NAME), 3000);
    try {
      const p = await run(
        dataDir,
        ["revoke", "d-keep"],
        {},
        { busyTimeoutMs: 50 },
      );
      expect(p.err).toHaveLength(1);
      expect(p.err[0]).toMatch(/^COMMAND_FAILED/);
      expect(p.out).toEqual([]);
      expect(p.exits).toEqual([1]);
    } finally {
      release();
    }
    await new Promise((r) => setTimeout(r, 200));
    const after = await run(dataDir, ["devices"]);
    expect(after.out[0]).toContain("active");
  });
});

describe("the command line itself", () => {
  test("an unknown command lists the ones that exist", async () => {
    const p = await run(newDataDir(), ["explode"]);
    expect(p.err).toEqual([
      "UNKNOWN_COMMAND explode",
      "COMMANDS pair | devices | revoke <deviceId>",
    ]);
    expect(p.exits).toEqual([1]);
  });

  test("a command name that every object happens to have is still unknown", async () => {
    for (const name of [
      "constructor",
      "toString",
      "__proto__",
      "hasOwnProperty",
    ]) {
      const p = await run(newDataDir(), [name]);
      expect(p.err[0], name).toBe(`UNKNOWN_COMMAND ${name}`);
      expect(p.exits).toEqual([1]);
    }
  });

  test("settings problems are reported the same way as when starting the server", async () => {
    const p = fakeProcess();
    await runCli({ [names.port]: "x" }, p.io, ["devices"], deps);
    expect(p.err).toContain(`DATA_DIR_MISSING (${names.dataDir})`);
    expect(p.exits).toEqual([1]);
  });

  test("a database from a newer version stops a command with a short code", async () => {
    const dataDir = newDataDir();
    const db = openDataDatabase(dataDir);
    db.run(`pragma user_version = ${DB_VERSION + 1}`, []);
    db.close();
    const p = await run(dataDir, ["devices"]);
    expect(p.err).toEqual(["COMMAND_FAILED (DB_TOO_NEW)"]);
    expect(p.exits).toEqual([1]);
  });

  test("a data folder that is a file stops a command without showing the path", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "wdip-cmd-")), "afile");
    writeFileSync(file, "x");
    const p = await run(file, ["devices"], {}, { noDatabase: true });
    expect(p.err).toEqual([`NO_DATABASE (${names.dataDir})`]);
    expect(p.err.join("")).not.toContain(file);
    expect(p.exits).toEqual([1]);
  });

  test("no command starts the server, as before", async () => {
    const dataDir = newDataDir();
    const p = fakeProcess();
    await runCli(await envFor(dataDir), p.io, [], deps);
    expect(p.handlers).toHaveLength(1);
    expect(p.out.map((l) => JSON.parse(l).event)).toContain("server-started");
    p.handlers[0]?.();
    await new Promise((r) => setTimeout(r, 200));
    expect(p.exits).toEqual([0]);
  });
});

describe("while the server is running", () => {
  test("a code made by the command works on the running server, and the command is not blocked", async () => {
    const dataDir = newDataDir();
    const env = await envFor(dataDir);
    const server = fakeProcess();
    await runCli(env, server.io, [], deps);
    try {
      const cmd = fakeProcess();
      await runCli(env, cmd.io, ["pair"], deps);
      expect(cmd.err).toEqual([]);
      const link = new URL(linkOf(cmd.out) ?? "");
      const code = new URLSearchParams(link.hash.slice(1)).get("code");
      const res = await fetch(`http://127.0.0.1:${env[names.port]}/pair`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, name: "내 폰" }),
      });
      expect(res.status).toBe(201);
      const { token } = (await res.json()) as { token: string };

      // List and revoke from the command line while the server keeps running.
      const list = fakeProcess();
      await runCli(env, list.io, ["devices"], deps);
      expect(list.out).toHaveLength(1);
      const id = list.out[0]?.split("\t")[0]?.replace("DEVICE ", "") ?? "";
      const revoke = fakeProcess();
      await runCli(env, revoke.io, ["revoke", id], deps);
      expect(revoke.out).toEqual([`REVOKED ${id}`]);

      // The running server stops accepting that token at once.
      const ping = await fetch(`http://127.0.0.1:${env[names.port]}/ping`, {
        headers: { authorization: `Bearer ${token}` },
      });
      expect(ping.status).toBe(401);
    } finally {
      server.handlers[0]?.();
      await new Promise((r) => setTimeout(r, 200));
    }
  });
});
