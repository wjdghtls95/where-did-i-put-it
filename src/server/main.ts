import { startServer } from "./start";

/** The program's entry point: settings come from environment variables, log lines go to stdout. */
async function main(): Promise<void> {
  const started = await startServer(process.env, {
    write: (line) => process.stdout.write(`${line}\n`),
  });
  if (!started.ok) {
    for (const problem of started.error) {
      process.stderr.write(`${problem.code} (${problem.variable})\n`);
    }
    process.exitCode = 1;
    return;
  }
  const stop = () => {
    started.value.close().finally(() => process.exit(0));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

main().catch((error: unknown) => {
  const code = (error as { code?: string } | null)?.code;
  process.stderr.write(
    `START_FAILED${code === undefined ? "" : ` (${code})`}\n`,
  );
  process.exitCode = 1;
});
