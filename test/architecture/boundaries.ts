/**
 * The rules of which code may use which, and a check that finds files that break them.
 *
 *   shared  can use only shared code (and no packages), so both sides can rely on it
 *   client  can use client and shared code
 *   server  can use server and shared code
 *
 * `client` and `server` never use each other.
 */
export const AREAS = ["shared", "client", "server"] as const;
export type Area = (typeof AREAS)[number];

const ALLOWED: Record<Area, readonly Area[]> = {
  shared: ["shared"],
  client: ["client", "shared"],
  server: ["server", "shared"],
};

export type SourceFile = { path: string; imports: string[] };
export type Violation = { file: string; imported: string; reason: string };

const IMPORT_PATTERNS = [
  // import ... from "x"   and   export ... from "x"   (also over several lines)
  /\b(?:import|export)\b[^"';]*?\bfrom\s*["']([^"']+)["']/g,
  // import "x"
  /\bimport\s*["']([^"']+)["']/g,
  // import("x")
  /\bimport\(\s*["']([^"']+)["']\s*\)/g,
];

/** Every module a file imports or re-exports, in the order they appear. */
export function importsOf(source: string): string[] {
  const found: { at: number; specifier: string }[] = [];
  for (const pattern of IMPORT_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      found.push({ at: match.index ?? 0, specifier: match[1] ?? "" });
    }
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.specifier);
}

/** The path (from the project root, without extension) a relative import points at. Packages give nothing. */
export function resolveImport(
  from: string,
  specifier: string,
): string | undefined {
  if (!specifier.startsWith(".")) {
    return undefined;
  }
  const parts = from.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "..") {
      parts.pop();
    } else if (part !== ".") {
      parts.push(part);
    }
  }
  return parts.join("/");
}

function areaOf(path: string): Area | undefined {
  if (!path.startsWith("src/")) {
    return undefined;
  }
  const name = path.split("/")[1];
  return AREAS.find((a) => a === name);
}

export function findViolations(files: SourceFile[]): Violation[] {
  const violations: Violation[] = [];
  for (const { path, imports } of files) {
    const area = areaOf(path);
    if (!area) {
      violations.push({
        file: path,
        imported: "",
        reason: `file is not inside an area (${AREAS.map((a) => `src/${a}`).join(", ")})`,
      });
      continue;
    }
    for (const specifier of imports) {
      const resolved = resolveImport(path, specifier);
      if (resolved === undefined) {
        if (area === "shared") {
          violations.push({
            file: path,
            imported: specifier,
            reason: "shared code must not depend on packages",
          });
        }
        continue;
      }
      const target = areaOf(resolved);
      if (!target || !ALLOWED[area].includes(target)) {
        violations.push({
          file: path,
          imported: resolved,
          reason: target
            ? `${area} code must not use ${target} code`
            : `${area} code must not use files outside the areas`,
        });
      }
    }
  }
  return violations;
}
