import { startServer } from "./start";

/** What the program may do to the outside world, so a test can stand in for the process. */
export type CliIo = {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
  /** Registers what to do when the program is asked to stop. */
  onSignal: (handler: () => void) => void;
  exit: (code: number) => void;
};

const EXIT_FAILED = 1;
const EXIT_OK = 0;

/**
 * Starts the server from environment settings. Problems are printed as short codes only (never a
 * value or a path, which could be private) and end with exit code 1.
 */
export async function runCli(
  env: Record<string, string | undefined>,
  io: CliIo,
): Promise<void> {
  let started: Awaited<ReturnType<typeof startServer>>;
  try {
    started = await startServer(env, { write: io.stdout });
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    io.stderr(`START_FAILED${code === undefined ? "" : ` (${code})`}`);
    io.exit(EXIT_FAILED);
    return;
  }
  if (!started.ok) {
    for (const problem of started.error) {
      io.stderr(`${problem.code} (${problem.variable})`);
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
