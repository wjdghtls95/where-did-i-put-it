/**
 * Finds numbers written straight into code. A value that someone may want to change, or that
 * must stay the same in two places, gets a name: in a `config.ts` file, or as a top-level
 * `const NAME = ...`. Only 0, 1, 2 and -1 (counting, indexes, padding) may stand alone.
 */
export type Finding = { file: string; line: number; text: string };

const ALLOWED_ALONE = new Set(["0", "1", "2", "-1"]);
const CONFIG_FILE = /(^|\/)config\.ts$/;
// A top-level constant with a SCREAMING_CASE name is a named value.
const NAMED_CONSTANT = /^\s*(export\s+)?const\s+[A-Z][A-Z0-9_]*\b/;
// A number that does not start inside a word (so `utf8`, `v4` and `ES2022` are not numbers,
// but `30MB` is).
const NUMBER = /(?<![\w.$])-?(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)/g;

/** The line without comments. `inBlock` carries a `/* ... *\/` comment over several lines. */
function withoutComments(rawLine: string, state: { inBlock: boolean }): string {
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

export function findHardcoded(path: string, source: string): Finding[] {
  if (CONFIG_FILE.test(path)) {
    return [];
  }
  const findings: Finding[] = [];
  const state = { inBlock: false };
  source.split("\n").forEach((rawLine, index) => {
    const line = withoutComments(rawLine, state);
    if (NAMED_CONSTANT.test(line)) {
      return;
    }
    const hasMagicNumber = [...line.matchAll(NUMBER)].some(
      (match) => !ALLOWED_ALONE.has(match[0]),
    );
    if (hasMagicNumber) {
      findings.push({ file: path, line: index + 1, text: rawLine.trim() });
    }
  });
  return findings;
}

/** Text that must be written in one place only (for example the name of the stored database). */
export function findStray(
  path: string,
  source: string,
  text: string,
): Finding[] {
  if (CONFIG_FILE.test(path)) {
    return [];
  }
  return source
    .split("\n")
    .flatMap((line, index) =>
      line.includes(text)
        ? [{ file: path, line: index + 1, text: line.trim() }]
        : [],
    );
}
