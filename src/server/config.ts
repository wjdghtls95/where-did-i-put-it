import type { Result } from "../shared/domain/records";

/** Everything the server needs to know to start. Built once from the environment. */
export type ServerConfig = {
  host: string;
  port: number;
  /** The folder that holds the database file and the photos. */
  dataDir: string;
  /** The one web address the phone app is served from; only it may call the API from a browser. */
  allowedOrigin: string;
  /** The biggest JSON body read, in bytes. */
  maxJsonBytes: number;
  /** How many bytes of a refused request are read before the connection is dropped. */
  drainLimitBytes: number;
  requestTimeoutMs: number;
  headersTimeoutMs: number;
  /** How often the server looks for connections that are too slow. */
  timeoutCheckIntervalMs: number;
  /** Pairing a new phone: how long a code works, and how many wrong codes are allowed in a window. */
  pairing: { ttlMs: number; failLimit: number; failWindowMs: number };
};

export const serverDefaults = {
  host: "127.0.0.1",
  port: 8451,
  maxJsonBytes: 64 * 1024,
  drainLimitBytes: 16 * 1024 * 1024,
  requestTimeoutMs: 30_000,
  headersTimeoutMs: 10_000,
  timeoutCheckIntervalMs: 5_000,
  pairing: { ttlMs: 600_000, failLimit: 20, failWindowMs: 60_000 },
  /** The server listens on this computer only; a tunnel such as Tailscale brings it to the phone. */
  loopbackHosts: ["127.0.0.1", "::1", "localhost"],
  portRange: { min: 1, max: 65535 },
  env: {
    host: "WDIP_HOST",
    port: "WDIP_PORT",
    dataDir: "WDIP_DATA_DIR",
    allowedOrigin: "WDIP_ALLOWED_ORIGIN",
  },
} as const;

export type ConfigErrorCode =
  | "DATA_DIR_MISSING"
  | "PORT_INVALID"
  | "HOST_NOT_LOOPBACK"
  | "ORIGIN_INVALID";

/** Names the variable, never its value, because a value could be a secret or a private path. */
export type ConfigError = { code: ConfigErrorCode; variable: string };

type Env = Record<string, string | undefined>;

function readPort(text: string | undefined): number | undefined {
  if (text === undefined) {
    return serverDefaults.port;
  }
  const { min, max } = serverDefaults.portRange;
  const port = /^[0-9]+$/.test(text) ? Number(text) : Number.NaN;
  return port >= min && port <= max ? port : undefined;
}

/** True for exactly `scheme://host[:port]`, so no path, no trailing slash and no wildcard. */
function isOrigin(text: string): boolean {
  try {
    const url = new URL(text);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.hostname !== "" &&
      url.origin === text
    );
  } catch {
    return false;
  }
}

/** Reads the settings from environment variables and reports every problem, not only the first. */
export function loadServerConfig(
  env: Env,
): Result<ServerConfig, ConfigError[]> {
  const names = serverDefaults.env;
  const errors: ConfigError[] = [];

  const dataDir = env[names.dataDir]?.trim() ?? "";
  if (dataDir === "") {
    errors.push({ code: "DATA_DIR_MISSING", variable: names.dataDir });
  }

  const port = readPort(env[names.port]);
  if (port === undefined) {
    errors.push({ code: "PORT_INVALID", variable: names.port });
  }

  const host = env[names.host] ?? serverDefaults.host;
  const loopback: readonly string[] = serverDefaults.loopbackHosts;
  if (!loopback.includes(host)) {
    errors.push({ code: "HOST_NOT_LOOPBACK", variable: names.host });
  }

  const allowedOrigin = env[names.allowedOrigin] ?? "";
  if (!isOrigin(allowedOrigin)) {
    errors.push({ code: "ORIGIN_INVALID", variable: names.allowedOrigin });
  }

  if (errors.length > 0 || port === undefined) {
    return { ok: false, error: errors };
  }
  return {
    ok: true,
    value: {
      host,
      port,
      dataDir,
      allowedOrigin,
      maxJsonBytes: serverDefaults.maxJsonBytes,
      drainLimitBytes: serverDefaults.drainLimitBytes,
      requestTimeoutMs: serverDefaults.requestTimeoutMs,
      headersTimeoutMs: serverDefaults.headersTimeoutMs,
      timeoutCheckIntervalMs: serverDefaults.timeoutCheckIntervalMs,
      pairing: { ...serverDefaults.pairing },
    },
  };
}
