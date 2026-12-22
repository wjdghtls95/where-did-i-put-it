import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { runCli } from "../../src/server/cli";
import { serverDefaults } from "../../src/server/config";
import { ORIGIN } from "./helpers";

const { env: names } = serverDefaults;

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const port = (probe.address() as { port: number }).port;
      probe.close(() => resolve(port));
    });
  });

/** A stand-in for the process: collects what would be printed and lets the test send a signal. */
function fakeProcess() {
  const out: string[] = [];
  const err: string[] = [];
  const exits: number[] = [];
  const handlers: (() => void)[] = [];
  return {
    out,
    err,
    exits,
    io: {
      stdout: (line: string) => out.push(line),
      stderr: (line: string) => err.push(line),
      onSignal: (handler: () => void) => handlers.push(handler),
      exit: (code: number) => exits.push(code),
    },
    signal: () => {
      for (const handler of handlers) {
        handler();
      }
    },
    handlerCount: () => handlers.length,
  };
}

const goodEnv = async (dataDir: string) => ({
  [names.dataDir]: dataDir,
  [names.port]: String(await freePort()),
  [names.allowedOrigin]: ORIGIN,
});

describe("runCli", () => {
  test("bad settings are printed as code and variable name only, and the exit code is 1", async () => {
    const p = fakeProcess();
    await runCli({ [names.port]: "secret-port-value" }, p.io);
    expect(p.exits).toEqual([1]);
    expect(p.err).toContain(`PORT_INVALID (${names.port})`);
    expect(p.err).toContain(`DATA_DIR_MISSING (${names.dataDir})`);
    expect(p.err.join("\n")).not.toContain("secret-port-value");
    expect(p.out).toEqual([]);
  });

  test("a data folder that is a file stops the start with a short code, no path and no stack", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wdip-cli-"));
    const file = join(dir, "afile");
    writeFileSync(file, "x");
    const p = fakeProcess();
    await runCli(await goodEnv(file), p.io);
    expect(p.exits).toEqual([1]);
    expect(p.err).toHaveLength(1);
    expect(p.err[0]).toMatch(/^START_FAILED/);
    expect(p.err[0]).not.toContain(file);
  });

  test("a good start prints its log to stdout, registers one signal handler and does not exit", async () => {
    const dataDir = join(mkdtempSync(join(tmpdir(), "wdip-cli-")), "data");
    const p = fakeProcess();
    await runCli(await goodEnv(dataDir), p.io);
    expect(p.exits).toEqual([]);
    expect(p.handlerCount()).toBe(1);
    expect(p.out.map((l) => JSON.parse(l).event)).toContain("server-started");
    p.signal();
    await new Promise((r) => setTimeout(r, 200));
    expect(p.exits).toEqual([0]);
  });

  test("a stop signal closes the server, logs it, and then exits with 0", async () => {
    const dataDir = join(mkdtempSync(join(tmpdir(), "wdip-cli-")), "data");
    const env = await goodEnv(dataDir);
    const p = fakeProcess();
    await runCli(env, p.io);
    const url = `http://127.0.0.1:${env[names.port]}/ping`;
    expect((await fetch(url)).status).toBe(401);
    p.signal();
    await new Promise((r) => setTimeout(r, 200));
    await expect(fetch(url)).rejects.toThrow();
    expect(p.out.map((l) => JSON.parse(l).event)).toContain("server-stopped");
    expect(p.exits).toEqual([0]);
  });

  test("a second signal while closing does not close twice or exit twice", async () => {
    const dataDir = join(mkdtempSync(join(tmpdir(), "wdip-cli-")), "data");
    const p = fakeProcess();
    await runCli(await goodEnv(dataDir), p.io);
    p.signal();
    p.signal();
    await new Promise((r) => setTimeout(r, 300));
    expect(p.exits).toEqual([0]);
    expect(
      p.out.filter((l) => JSON.parse(l).event === "server-stopped"),
    ).toHaveLength(1);
  });
});
