import { describe, expect, test } from "vitest";
import {
  loadServerConfig,
  type ServerConfig,
  serverDefaults,
} from "../../src/server/config";

const { env: names } = serverDefaults;
const good = {
  [names.dataDir]: "/data/wdip",
  [names.allowedOrigin]: "https://phone.example.ts.net:9443",
};

const load = (extra: Record<string, string | undefined> = {}) =>
  loadServerConfig({ ...good, ...extra });

const codes = (result: ReturnType<typeof load>) =>
  result.ok ? [] : result.error.map((e) => e.code);

describe("loadServerConfig", () => {
  test("takes the defaults for everything that is left out", () => {
    const result = load();
    expect(result.ok).toBe(true);
    const config = (result as { value: ServerConfig }).value;
    expect(config.host).toBe(serverDefaults.host);
    expect(config.port).toBe(serverDefaults.port);
    expect(config.dataDir).toBe("/data/wdip");
    expect(config.allowedOrigin).toBe("https://phone.example.ts.net:9443");
  });

  test("reads a port and a loopback host from the environment", () => {
    const result = load({ [names.port]: "9000", [names.host]: "::1" });
    expect(result).toMatchObject({
      ok: true,
      value: { port: 9000, host: "::1" },
    });
  });

  test("a missing data folder is an error that names the variable", () => {
    const result = loadServerConfig({
      [names.allowedOrigin]: good[names.allowedOrigin],
    });
    expect(result).toEqual({
      ok: false,
      error: [{ code: "DATA_DIR_MISSING", variable: names.dataDir }],
    });
  });

  test("an empty or blank data folder counts as missing", () => {
    expect(codes(load({ [names.dataDir]: "   " }))).toEqual([
      "DATA_DIR_MISSING",
    ]);
  });

  test("a port that is not a whole number from 1 to 65535 is refused", () => {
    for (const bad of ["abc", "0", "65536", "-1", "80.5", "", "1e3", "9000 "]) {
      expect(codes(load({ [names.port]: bad }))).toEqual(["PORT_INVALID"]);
    }
    expect(load({ [names.port]: "65535" }).ok).toBe(true);
    expect(load({ [names.port]: "1" }).ok).toBe(true);
  });

  test("a host that is not this computer only is refused, so the plain-http API is never open to the network", () => {
    for (const bad of ["0.0.0.0", "192.168.0.5", "::", "example.com", ""]) {
      expect(codes(load({ [names.host]: bad }))).toEqual(["HOST_NOT_LOOPBACK"]);
    }
    for (const ok of ["127.0.0.1", "::1", "localhost"]) {
      expect(load({ [names.host]: ok }).ok).toBe(true);
    }
  });

  test("the allowed origin must be given and be exactly an origin", () => {
    expect(codes(loadServerConfig({ [names.dataDir]: "/d" }))).toEqual([
      "ORIGIN_INVALID",
    ]);
    for (const bad of [
      "*",
      "null",
      "phone.example.ts.net",
      "https://phone.example.ts.net/",
      "https://phone.example.ts.net/path",
      "ftp://phone.example.ts.net",
      "https://",
    ]) {
      expect(codes(load({ [names.allowedOrigin]: bad }))).toEqual([
        "ORIGIN_INVALID",
      ]);
    }
    expect(load({ [names.allowedOrigin]: "http://localhost:5173" }).ok).toBe(
      true,
    );
  });

  test("reports every problem at once, not only the first", () => {
    const result = loadServerConfig({
      [names.port]: "x",
      [names.host]: "0.0.0.0",
    });
    expect(codes(result).sort()).toEqual(
      [
        "DATA_DIR_MISSING",
        "HOST_NOT_LOOPBACK",
        "ORIGIN_INVALID",
        "PORT_INVALID",
      ].sort(),
    );
  });

  test("does not echo values back in the errors, since a value could be a secret path", () => {
    const result = load({ [names.port]: "secret-value" });
    expect(JSON.stringify(result)).not.toContain("secret-value");
  });
});
