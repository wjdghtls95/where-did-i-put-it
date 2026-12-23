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

/** What carries over from one line to the next: an open block comment or an open template string. */
type ScanState = { inBlock: boolean; inTemplate: boolean };

const newState = (): ScanState => ({ inBlock: false, inTemplate: false });

/**
 * The line without its comments. A `//` or a `/*` inside text between quotes is text, not a
 * comment, so the code after it on the same line is still read. This is a scanner, not a parser,
 * and it can be wrong in rare cases in both directions: a quote inside a regular expression can
 * make it read more than it should (a false alarm), and a regular expression that contains a block
 * comment mark, or a single backtick, can make it skip code that follows (a miss). It is a second
 * line of defence: the page's Content-Security-Policy and the reviews come first.
 */
function codeOf(rawLine: string, state: ScanState): string {
  let out = "";
  let quote: string | undefined = state.inTemplate ? "`" : undefined;

  for (let i = 0; i < rawLine.length; i++) {
    const ch = rawLine[i] ?? "";
    const next = rawLine[i + 1] ?? "";

    if (state.inBlock) {
      if (ch === "*" && next === "/") {
        state.inBlock = false;
        i++;
      }

      continue;
    }

    if (quote !== undefined) {
      out += ch;

      if (ch === "\\") {
        out += next;
        i++;
      } else if (ch === quote) {
        quote = undefined;
        state.inTemplate = false;
      }

      continue;
    }

    if (ch === "/" && next === "/") {
      break;
    }

    if (ch === "/" && next === "*") {
      state.inBlock = true;
      i++;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      state.inTemplate = ch === "`";
    }

    out += ch;
  }

  return out;
}

/** The dangerous calls in one source file. */
export function findDangerous(path: string, source: string): Finding[] {
  const findings: Finding[] = [];
  const state = newState();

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
  "src/client/sync/httpSink.ts",
  "src/client/sync/pair.ts",
  "src/server/handlers.ts",
  "src/shared/backup/parse.ts",
];

/** Reading text as JSON: `JSON.parse(...)`, or `response.json()` / `request.json()` on a response or request. */
export const READS_JSON = /\bJSON\.parse\s*\(|\.\s*json\s*\(/;

/** Files that read outside text as JSON but are not in `allowed`. */
export function findUnreviewedJsonReaders(
  files: ReadonlyArray<{ path: string; source: string }>,
  allowed: readonly string[],
): string[] {
  return files
    .filter(({ path, source }) => {
      const state = newState();

      return (
        !allowed.includes(path) &&
        source.split("\n").some((raw) => READS_JSON.test(codeOf(raw, state)))
      );
    })
    .map(({ path }) => path);
}
