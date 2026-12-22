import { randomBytes } from "node:crypto";
import { parseServerUrl } from "../shared/contract/serverUrl";
import type { Result } from "../shared/domain/records";
import { revokeDevice } from "./auth";
import {
  type ConfigError,
  readAllowedOrigin,
  readDataDir,
  serverDefaults,
} from "./config";
import type { Db } from "./db";
import { createPairingCode } from "./pairing";
import { openExistingDatabase, startServer } from "./start";

/** What the program may do to the outside world, so a test can stand in for the process. */
export type CliIo = {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
  /** Registers what to do when the program is asked to stop. */
  onSignal: (handler: () => void) => void;
  exit: (code: number) => void;
};

/** Things a command cannot decide alone (the clock, randomness), so a test can provide them. */
export type CliDeps = {
  now: () => number;
  randomBytes: (n: number) => Uint8Array;
  /** How long a command waits for another program that holds the database. */
  busyTimeoutMs?: number;
};

const defaultDeps: CliDeps = {
  now: Date.now,
  randomBytes: (n) => new Uint8Array(randomBytes(n)),
};

const EXIT_FAILED = 1;
const EXIT_OK = 0;

type Env = Record<string, string | undefined>;

/** Everything a command may use. */
type Context = { args: string[]; env: Env; io: CliIo; deps: CliDeps };

/** A command as the table holds it: it does everything from checking its inputs to reporting. */
type Command = {
  /** How to write the command, shown when it is used wrongly. */
  usage: string;
  execute: (context: Context) => number;
};

const describe = (problem: ConfigError) =>
  `${problem.code} (${problem.variable})`;

/** Short code of a failure: never the message, which could hold a private path or a value. */
function failureCode(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  return code === undefined ? "" : ` (${code})`;
}

/**
 * Makes a command from its parts, so the steps around them are written once and cannot differ:
 * the data folder and the command's own inputs are checked before any file is touched, only a
 * database that already exists is opened, a failure while working is reported with a short code,
 * and the database is closed whatever happens.
 *
 * `prepare` checks the command's own inputs and hands what it found to `run`.
 */
function defineCommand<Prepared>(spec: {
  usage: string;
  prepare: (context: Context) => Result<Prepared, string[]>;
  run: (db: Db, context: Context, prepared: Prepared) => number;
}): Command {
  return {
    usage: spec.usage,
    execute(context) {
      const { io, env, deps } = context;
      const dataDir = readDataDir(env);
      const prepared = spec.prepare(context);
      if (!dataDir.ok || !prepared.ok) {
        const lines = [
          ...(dataDir.ok ? [] : [describe(dataDir.error)]),
          ...(prepared.ok ? [] : prepared.error),
        ];
        for (const line of lines) {
          io.stderr(line);
        }
        return EXIT_FAILED;
      }

      let db: Db | undefined;
      try {
        db = openExistingDatabase(
          dataDir.value,
          deps.busyTimeoutMs === undefined
            ? {}
            : { busyTimeoutMs: deps.busyTimeoutMs },
        );
        if (db === undefined) {
          io.stderr(`NO_DATABASE (${serverDefaults.env.dataDir})`);
          return EXIT_FAILED;
        }
        return spec.run(db, context, prepared.value);
      } catch (error) {
        // Without this the program would end silently, and the user could not tell whether a
        // revoke had happened.
        io.stderr(`COMMAND_FAILED${failureCode(error)}`);
        return EXIT_FAILED;
      } finally {
        db?.close();
      }
    },
  };
}

/**
 * The commands, one entry each. To add a command, add an entry here: its name, how to use it,
 * what it checks, and what it does.
 */
const COMMANDS: Record<string, Command> = {
  pair: defineCommand({
    usage: "pair",
    prepare: ({ env }) => {
      const origin = readAllowedOrigin(env);
      const publicUrl = parseServerUrl(env[serverDefaults.env.publicUrl] ?? "");
      if (origin.ok && publicUrl.ok) {
        return {
          ok: true,
          value: { origin: origin.value, publicUrl: publicUrl.value },
        };
      }
      return {
        ok: false,
        error: [
          ...(origin.ok ? [] : [describe(origin.error)]),
          ...(publicUrl.ok
            ? []
            : [`PUBLIC_URL_INVALID (${serverDefaults.env.publicUrl})`]),
        ],
      };
    },
    run(db, { io, deps }, { origin, publicUrl }) {
      const made = createPairingCode(db, {
        ...deps,
        ttlMs: serverDefaults.pairing.ttlMs,
      });
      // The code travels in the part of the address after "#", which a browser never sends on.
      const fragment = new URLSearchParams({
        server: publicUrl,
        code: made.code,
      });
      io.stdout(`PAIR_LINK ${origin}/#${fragment.toString()}`);
      io.stdout(`PAIR_EXPIRES ${new Date(made.expiresAt).toISOString()}`);
      return EXIT_OK;
    },
  }),
  devices: defineCommand({
    usage: "devices",
    prepare: () => ({ ok: true, value: undefined }),
    run(db, { io }) {
      const rows = db.all(
        "select id, name, created_at, revoked_at from devices order by created_at, id",
        [],
      );
      for (const row of rows) {
        const state = row.revoked_at === null ? "active" : "revoked";
        const created = new Date(Number(row.created_at)).toISOString();
        io.stdout(`DEVICE ${row.id}\t${state}\t${row.name}\t${created}`);
      }
      return EXIT_OK;
    },
  }),
  revoke: defineCommand({
    usage: "revoke <deviceId>",
    prepare: ({ args }) =>
      args[0] === undefined
        ? { ok: false, error: ["USAGE revoke <deviceId>"] }
        : { ok: true, value: args[0] },
    run(db, { io, deps }, id) {
      if (!revokeDevice(db, id, deps).ok) {
        io.stderr("NOT_FOUND");
        return EXIT_FAILED;
      }
      io.stdout(`REVOKED ${id}`);
      return EXIT_OK;
    },
  }),
};

const commandList = () =>
  Object.values(COMMANDS)
    .map((c) => c.usage)
    .join(" | ");

/** Runs one command and returns its exit code. The server is not started. */
function runCommand(name: string, context: Context): number {
  // hasOwn: a name like "constructor" must not find something on the table's prototype.
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (command === undefined) {
    context.io.stderr(`UNKNOWN_COMMAND ${name}`);
    context.io.stderr(`COMMANDS ${commandList()}`);
    return EXIT_FAILED;
  }
  return command.execute(context);
}

/**
 * Starts the server from environment settings, or runs one command (`pair`, `devices`, `revoke`).
 * Problems are printed as short codes only (never a value or a path, which could be private) and
 * end with exit code 1.
 */
export async function runCli(
  env: Env,
  io: CliIo,
  args: string[] = [],
  deps: CliDeps = defaultDeps,
): Promise<void> {
  const [commandName, ...rest] = args;
  if (commandName !== undefined) {
    io.exit(runCommand(commandName, { args: rest, env, io, deps }));
    return;
  }

  let started: Awaited<ReturnType<typeof startServer>>;
  try {
    started = await startServer(env, { write: io.stdout });
  } catch (error) {
    io.stderr(`START_FAILED${failureCode(error)}`);
    io.exit(EXIT_FAILED);
    return;
  }
  if (!started.ok) {
    for (const problem of started.error) {
      io.stderr(describe(problem));
    }
    io.exit(EXIT_FAILED);
    return;
  }

  let stopping = false;
  io.onSignal(() => {
    if (stopping) {
      return;
    }
    stopping = true;
    started.value.close().finally(() => io.exit(EXIT_OK));
  });
}
