import { runCli } from "./cli";

/** The program's entry point: the only file that touches the real process. */
runCli(
  process.env,
  {
    stdout: (line) => process.stdout.write(`${line}\n`),
    stderr: (line) => process.stderr.write(`${line}\n`),
    onSignal: (handler) => {
      process.once("SIGINT", handler);
      process.once("SIGTERM", handler);
    },
    exit: (code) => process.exit(code),
  },
  process.argv.slice(2),
).catch(() => process.exit(1));
