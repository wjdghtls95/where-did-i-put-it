/**
 * Finds code that would let text from outside run as code or markup, or that reads outside data
 * without a place where it is checked. These are the ways a page like this one is attacked: a name
 * or a backup file that carries a script, a link that carries a value. The page keeps no such
 * code today; this keeps it that way, because a later change that adds one must be seen and argued.
 */
export type Finding = { file: string; line: number; text: string; why: string };

/** Ways to turn a string into markup or code. Nothing in the app needs any of them. */
const DANGEROUS: ReadonlyArray<{ pattern: RegExp; why: string }> = [
  { pattern: /\.(innerHTML|outerHTML)\b/, why: "turns text into markup" },
  { pattern: /\binsertAdjacentHTML\b/, why: "turns text into markup" },
  {
    pattern: /\bdocument\.write(ln)?\s*\(/,
    why: "writes markup into the page",
  },
  { pattern: /\bcreateContextualFragment\b/, why: "turns text into markup" },
  { pattern: /\.srcdoc\b/, why: "turns text into a page" },
  { pattern: /\beval\s*\(/, why: "runs text as code" },
  { pattern: /\bnew\s+Function\s*\(/, why: "runs text as code" },
  {
    pattern: /\b(setTimeout|setInterval)\s*\(\s*["'`]/,
    why: "runs text as code",
  },
  { pattern: /\bimportScripts\s*\(/, why: "loads code from an address" },
  { pattern: /\bwindow\.open\s*\(/, why: "opens an address chosen by data" },
  {
    pattern: /\blocation\s*(\.href)?\s*=[^=]/,
    why: "sends the page to an address",
  },
  {
    pattern: /\bpostMessage\s*\(/,
    why: "talks to another page, which must be reviewed",
  },
  { pattern: /\bdangerouslySet/, why: "turns text into markup" },
];

/** The line without `//` comments and without text between quotes inside a `/* *\/` block. */
function codeOf(rawLine: string, state: { inBlock: boolean }): string {
  let line = rawLine;

  if (state.inBlock) {
    const end = line.indexOf("*/");

    if (end === -1) {
      return "";
    }

    line = line.slice(end + 2);
    state.inBlock = false;
  }

  line = line.replace(/\/\*.*?\*\//g, "");

  const start = line.indexOf("/*");

  if (start !== -1) {
    line = line.slice(0, start);
    state.inBlock = true;
  }

  return line.replace(/\/\/.*$/, "");
}

/** The dangerous calls in one source file. */
export function findDangerous(path: string, source: string): Finding[] {
  const findings: Finding[] = [];
  const state = { inBlock: false };

  source.split("\n").forEach((raw, index) => {
    const line = codeOf(raw, state);

    for (const { pattern, why } of DANGEROUS) {
      if (pattern.test(line)) {
        findings.push({ file: path, line: index + 1, text: raw.trim(), why });
      }
    }
  });

  return findings;
}

/**
 * The files that read outside text as JSON. Each one checks what it reads before anything uses it.
 * A new file that reads JSON from outside has to be added here on purpose, after the check exists.
 */
export const JSON_READERS: readonly string[] = [
  "src/client/sync/connection.ts",
  "src/server/handlers.ts",
  "src/shared/backup/parse.ts",
];

/** Files that call `JSON.parse` but are not in `allowed`. */
export function findUnreviewedJsonReaders(
  files: ReadonlyArray<{ path: string; source: string }>,
  allowed: readonly string[],
): string[] {
  return files
    .filter(({ path, source }) => {
      const state = { inBlock: false };

      return (
        !allowed.includes(path) &&
        source
          .split("\n")
          .some((raw) => /\bJSON\.parse\s*\(/.test(codeOf(raw, state)))
      );
    })
    .map(({ path }) => path);
}
